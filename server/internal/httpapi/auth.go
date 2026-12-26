package httpapi

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"
)

const (
	cookieName  = "kpfc_session"
	sessionTTL  = 24 * time.Hour
	maxFailures = 10
	failWindow  = 15 * time.Minute
)

type loginLimiter struct {
	mu    sync.Mutex
	fails map[string][]time.Time
}

func newLoginLimiter() *loginLimiter { return &loginLimiter{fails: map[string][]time.Time{}} }

func (l *loginLimiter) blocked(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	var recent []time.Time
	for _, t := range l.fails[ip] {
		if time.Since(t) < failWindow {
			recent = append(recent, t)
		}
	}
	if len(recent) == 0 {
		delete(l.fails, ip)
	} else {
		l.fails[ip] = recent
	}
	return len(recent) >= maxFailures
}

func (l *loginLimiter) fail(ip string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.fails[ip] = append(l.fails[ip], time.Now())
}

// clientIP uses the last X-Forwarded-For hop, the one our own proxy appended.
func clientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		parts := strings.Split(xff, ",")
		return strings.TrimSpace(parts[len(parts)-1])
	}
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	return host
}

// sign binds the session to the password hash, so changing the password logs
// everyone out.
func (s *Server) sign(payload, passwordHash string) string {
	mac := hmac.New(sha256.New, []byte(s.cfg.SessionSecret))
	mac.Write([]byte(payload + "|" + passwordHash))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) error {
	ip := clientIP(r)
	if s.limiter.blocked(ip) {
		return fail(429, "Too many attempts. Try again in 15 minutes.")
	}
	var in struct{ Username, Password string }
	if err := readJSON(r, &in); err != nil {
		return err
	}
	u, err := s.store.GetUser(r.Context(), strings.TrimSpace(in.Username))
	if err != nil || bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(in.Password)) != nil {
		s.limiter.fail(ip)
		return fail(401, "Wrong username or password")
	}
	payload := base64.RawURLEncoding.EncodeToString([]byte(u.Username)) + "." +
		strconv.FormatInt(time.Now().Add(sessionTTL).Unix(), 10)
	s.setCookie(w, payload+"."+s.sign(payload, u.PasswordHash), int(sessionTTL.Seconds()))
	return ok(w)
}

func (s *Server) setCookie(w http.ResponseWriter, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: value, Path: "/", MaxAge: maxAge,
		HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteStrictMode})
}

func (s *Server) logout(w http.ResponseWriter, _ *http.Request) error {
	s.setCookie(w, "", -1)
	return ok(w)
}

// session returns the logged-in username, or "".
func (s *Server) session(r *http.Request) string {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return ""
	}
	parts := strings.Split(c.Value, ".")
	if len(parts) != 3 {
		return ""
	}
	exp, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil || time.Now().Unix() > exp {
		return ""
	}
	name, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return ""
	}
	u, err := s.store.GetUser(r.Context(), string(name))
	if err != nil || !hmac.Equal([]byte(parts[2]), []byte(s.sign(parts[0]+"."+parts[1], u.PasswordHash))) {
		return ""
	}
	return u.Username
}

type actorKey struct{}

func (s *Server) requireAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user := s.session(r)
		if user == "" {
			writeError(w, fail(401, "Please log in"))
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), actorKey{}, user)))
	})
}

func actor(r *http.Request) string {
	a, _ := r.Context().Value(actorKey{}).(string)
	return a
}

func (s *Server) me(w http.ResponseWriter, r *http.Request) error {
	writeJSON(w, 200, map[string]string{"username": actor(r)})
	return nil
}
