// Command server runs the KPFC tracker.
//
//	server                 run the site
//	server hash-password   read a password on stdin, print its bcrypt hash
//	server reset-rehearsal wipe and re-seed the hidden rehearsal tournament
//	server reset-match N   set match N of the real tournament back to not started
//	server reset-matches   set every match of the real tournament back to not started
package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"golang.org/x/crypto/bcrypt"

	"kpfc/internal/httpapi"
	"kpfc/internal/seed"
	"kpfc/internal/store"
	"kpfc/internal/store/db"
)

func main() {
	cmd := ""
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}
	var err error
	switch cmd {
	case "":
		err = run()
	case "hash-password":
		err = hashPassword()
	case "reset-rehearsal":
		err = resetRehearsal()
	case "reset-match", "reset-matches":
		err = resetMatches(os.Args[1:])
	default:
		err = fmt.Errorf("unknown command %q", cmd)
	}
	if err != nil {
		slog.Error("fatal", "err", err)
		os.Exit(1)
	}
}

func hashPassword() error {
	line, err := bufio.NewReader(os.Stdin).ReadString('\n')
	line = strings.TrimRight(line, "\r\n")
	if line == "" {
		return fmt.Errorf("no password given: %v", err)
	}
	h, err := bcrypt.GenerateFromPassword([]byte(line), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	fmt.Println(string(h))
	return nil
}

func resetRehearsal() error {
	ctx := context.Background()
	s, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer s.Pool.Close()
	// Only ever the hidden rehearsal copy; the queries cannot touch the real one.
	// Matches go first because their events reference teams and players.
	if err := s.Tx(ctx, func(q *db.Queries) error {
		if err := q.DeleteRehearsalMatches(ctx); err != nil {
			return err
		}
		return q.DeleteRehearsal(ctx)
	}); err != nil {
		return err
	}
	return seed.Run(ctx, s)
}

// resetMatches clears goals, cards, clock and shootouts. Teams, players and
// kick-off times stay as they are.
func resetMatches(args []string) error {
	only := 0
	if args[0] == "reset-match" {
		if len(args) != 2 {
			return errors.New("give a match number, for example: reset-match 1")
		}
		n, err := strconv.Atoi(args[1])
		if err != nil || n < 1 {
			return fmt.Errorf("%q is not a match number", args[1])
		}
		only = n
	}
	ctx := context.Background()
	s, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer s.Pool.Close()
	return s.Tx(ctx, func(q *db.Queries) error {
		t, err := q.GetTournament(ctx, seed.RealSlug)
		if err != nil {
			return err
		}
		if _, err := q.LockTournament(ctx, t.ID); err != nil {
			return err
		}
		matches, err := q.ListMatches(ctx, t.ID)
		if err != nil {
			return err
		}
		var ids []int64
		for _, m := range matches {
			if only == 0 || int(m.Number) == only {
				ids = append(ids, m.ID)
			}
		}
		if len(ids) == 0 {
			return fmt.Errorf("there is no match %d", only)
		}
		n, err := q.ClearEvents(ctx, ids)
		if err != nil {
			return err
		}
		if err := q.ClearClock(ctx, ids); err != nil {
			return err
		}
		if err := q.ClearShootouts(ctx, ids); err != nil {
			return err
		}
		if err := q.UnplayMatches(ctx, ids); err != nil {
			return err
		}
		if only == 0 {
			if err := q.ClearOverrides(ctx, t.ID); err != nil {
				return err
			}
		}
		if err := store.Audit(ctx, q, "command line", strings.Join(args, " "), "tournament", t.ID, nil, nil, ""); err != nil {
			return err
		}
		fmt.Printf("Reset %d match(es) to not started, removing %d goals and cards.\n", len(ids), n)
		return nil
	})
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func run() error {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	user, hash, secret := os.Getenv("ADMIN_USERNAME"), os.Getenv("ADMIN_PASSWORD_HASH"), os.Getenv("SESSION_SECRET")
	if user == "" || len(secret) < 32 {
		return errors.New("ADMIN_USERNAME and a SESSION_SECRET of at least 32 characters are required")
	}
	if _, err := bcrypt.Cost([]byte(hash)); err != nil {
		return fmt.Errorf("ADMIN_PASSWORD_HASH is not a bcrypt hash (is it single-quoted in .env?): %w", err)
	}

	s, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer s.Pool.Close()
	if err := seed.Run(ctx, s); err != nil {
		return fmt.Errorf("seed: %w", err)
	}
	// The environment is the only source of accounts for now.
	if err := s.UpsertUser(ctx, db.UpsertUserParams{Username: user, PasswordHash: hash}); err != nil {
		return err
	}
	if err := s.DeleteOtherUsers(ctx, user); err != nil {
		return err
	}

	srv := &http.Server{
		Addr: env("ADDR", ":8080"),
		Handler: httpapi.New(s, httpapi.Config{SessionSecret: secret,
			CookieSecure: env("COOKIE_SECURE", "true") != "false", WebDir: env("WEB_DIR", "../web/dist")}),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second,
		WriteTimeout: 30 * time.Second, IdleTimeout: 2 * time.Minute,
	}
	go func() {
		<-ctx.Done()
		c, done := context.WithTimeout(context.Background(), 5*time.Second)
		defer done()
		_ = srv.Shutdown(c)
	}()
	slog.Info("listening", "addr", srv.Addr)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
