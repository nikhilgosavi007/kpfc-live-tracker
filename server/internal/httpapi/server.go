// Package httpapi serves the public snapshot, the organiser API and the built
// React app.
package httpapi

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"

	"kpfc/internal/domain"
	"kpfc/internal/store"
)

type Config struct {
	SessionSecret string
	CookieSecure  bool
	WebDir        string
}

type Server struct {
	store   *store.Store
	cfg     Config
	limiter *loginLimiter
}

func New(s *store.Store, cfg Config) http.Handler {
	srv := &Server{store: s, cfg: cfg, limiter: newLoginLimiter()}
	r := chi.NewRouter()
	r.Use(middleware.Recoverer, middleware.Compress(5), securityHeaders)
	r.Get("/healthz", srv.health)
	r.Route("/api", func(r chi.Router) {
		r.Use(noStore, limitBody)
		r.Get("/t/{slug}", handle(srv.snapshot))
		r.Post("/admin/login", handle(srv.login))
		r.Post("/admin/logout", handle(srv.logout))
		r.Group(func(r chi.Router) {
			r.Use(srv.requireAdmin)
			r.Get("/admin/me", handle(srv.me))
			r.Post("/admin/matches/{id}/clock", handle(srv.clock))
			r.Post("/admin/matches/{id}/events", handle(srv.addEvent))
			r.Post("/admin/matches/{id}/shootout", handle(srv.shootout))
			r.Post("/admin/matches/{id}/confirm", handle(srv.confirm))
			r.Post("/admin/matches/{id}/reopen", handle(srv.reopen))
			r.Patch("/admin/matches/{id}", handle(srv.reschedule))
			r.Patch("/admin/events/{id}", handle(srv.editEvent))
			r.Delete("/admin/events/{id}", handle(srv.deleteEvent))
			r.Post("/admin/teams/{id}/players", handle(srv.addPlayer))
			r.Patch("/admin/teams/{id}", handle(srv.editTeam))
			r.Patch("/admin/players/{id}", handle(srv.editPlayer))
			r.Post("/admin/rehearsal/reset", handle(srv.resetRehearsal))
			r.Put("/admin/t/{slug}/tiebreak", handle(srv.tiebreak))
			r.Get("/admin/t/{slug}/export.json", handle(srv.exportJSON))
			r.Get("/admin/t/{slug}/export.csv", handle(srv.exportCSV))
		})
		r.NotFound(func(w http.ResponseWriter, _ *http.Request) { writeError(w, fail(404, "Not found")) })
	})
	r.Get("/*", srv.web)
	return r
}

// apiError is safe to show to the organiser.
type apiError struct {
	Code    int
	Message string
}

func (e apiError) Error() string { return e.Message }

func fail(code int, msg string) error { return apiError{code, msg} }

func handle(fn func(http.ResponseWriter, *http.Request) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := fn(w, r); err != nil {
			writeError(w, err)
		}
	}
}

func writeError(w http.ResponseWriter, err error) {
	var ae apiError
	switch {
	case errors.As(err, &ae):
	case errors.Is(err, pgx.ErrNoRows):
		ae = apiError{404, "Not found"}
	case errors.Is(err, domain.ErrClockAction):
		ae = apiError{409, err.Error()}
	default:
		slog.Error("request failed", "err", err)
		ae = apiError{500, "Something went wrong on the server"}
	}
	writeJSON(w, ae.Code, map[string]string{"error": ae.Message})
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func ok(w http.ResponseWriter) error {
	writeJSON(w, 200, map[string]bool{"ok": true})
	return nil
}

func readJSON(r *http.Request, v any) error {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return fail(400, "Invalid request")
	}
	return nil
}

func pathID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		return 0, fail(404, "Not found")
	}
	return id, nil
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func limitBody(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
		next.ServeHTTP(w, r)
	})
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "same-origin")
		next.ServeHTTP(w, r)
	})
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	if err := s.store.Pool.Ping(r.Context()); err != nil {
		writeError(w, fail(503, "database unavailable"))
		return
	}
	_ = ok(w)
}

// web serves the built app, falling back to index.html for client-side routes.
func (s *Server) web(w http.ResponseWriter, r *http.Request) {
	name := filepath.Join(s.cfg.WebDir, filepath.FromSlash(path.Clean("/"+r.URL.Path)))
	if st, err := os.Stat(name); err == nil && !st.IsDir() {
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		http.ServeFile(w, r, name)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/assets/") {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, r, filepath.Join(s.cfg.WebDir, "index.html"))
}

// now is truncated to what Postgres and JSON both keep.
func now() time.Time { return time.Now().UTC().Truncate(time.Millisecond) }
