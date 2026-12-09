package httpapi

import (
	"context"
	"database/sql"
	"goblincwl/quartz-server/internal/openlist"
	"goblincwl/quartz-server/internal/settings"
	"net/http"
	"strings"
	"time"
)

func (s *Server) openlist(mux *http.ServeMux) {
	if s.OpenList == nil {
		return
	}
	routes := &openlist.Routes{Adapter: s.OpenList, BaseURL: func(ctx context.Context) (string, error) {
		values, err := (settings.Store{DB: s.DB}).Read(ctx, false)
		if err != nil {
			return "", err
		}
		value, _ := values["openlist.url"].(string)
		return value, nil
	}, Client: &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
	mux.HandleFunc("GET /api/public/quartz/entries", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		entries, err := s.OpenList.Entries(r.Context())
		if err != nil {
			s.fail(w, err)
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=30")
		JSON(w, 200, map[string]any{"entries": entries})
	})
	mux.HandleFunc("OPTIONS /api/public/quartz/entries", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("/internal/share/route", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" && r.Method != "HEAD" {
			w.WriteHeader(405)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 9*time.Second)
		defer cancel()
		route := openlist.ParseRoute(r.Header.Get("X-Drive-URI"))
		file, err := routes.Lookup(ctx, route)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		if file == nil {
			w.WriteHeader(404)
			return
		}
		prefix := "/Share"
		switch route.View {
		case "share":
			prefix += "/分享/" + route.Share
		case "storage":
			prefix += "/空间"
		default:
			first := strings.Split(strings.TrimPrefix(route.Path, "/"), "/")[0]
			if first == "空间" || first == "分享" || first == "访客" {
				prefix += "/访客"
			}
		}
		dest := strings.TrimSuffix(prefix+route.Path, "/")
		if file.IsDir || route.Path == "/" {
			dest += "/"
		}
		var metadata projectMetadata
		if route.View == "share" && route.Path == "/" {
			metadata.Title = route.Share
			if !file.ProtectedShare {
				var title, description string
				err := s.DB.QueryRowContext(ctx, "SELECT title,description FROM content WHERE type='share' AND slug=? AND encrypted=0", "Share/分享/"+route.Share).Scan(&title, &description)
				if err != nil && err != sql.ErrNoRows {
					w.WriteHeader(http.StatusServiceUnavailable)
					return
				}
				if title != "" {
					metadata.Title = title
				}
				metadata.Description = description
				if file.IsDir {
					metadata.SchemaType = "CollectionPage"
				} else {
					metadata.SchemaType = "WebPage"
				}
			}
		}
		s.serveProjectPage(w, r, "Share", dest, nil, route.Path != "/" || route.View == "storage" || file.ProtectedShare, metadata)
	})
}
