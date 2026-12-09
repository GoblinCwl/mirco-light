package httpapi

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

var videoPageID = regexp.MustCompile("^BV[0-9A-Za-z]{10}$")

func (s *Server) projectRoute(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	parts := strings.Split(strings.TrimSuffix(strings.TrimPrefix(r.Header.Get("X-Project-Path"), "/"), "/"), "/")
	exists, ready := false, false
	var err error
	canonical := "/" + strings.Join(parts, "/") + "/"
	query := url.Values{}
	args, _ := url.ParseQuery(r.Header.Get("X-Project-Query"))
	var metadata projectMetadata
	noindex := false
	switch {
	case len(parts) == 1 && parts[0] == "Repo":
		exists = true
		for _, key := range []string{"sort", "language", "page"} {
			if args.Get(key) != "" {
				noindex = true
			}
		}
	case len(parts) == 2 && parts[0] == "Repo" && parts[1] != "":
		var slug string
		err = s.DB.QueryRowContext(ctx, "SELECT slug,title,description FROM content WHERE type='repo' AND LOWER(slug)=LOWER(?) LIMIT 1", "Repo/"+parts[1]).Scan(&slug, &metadata.Title, &metadata.Description)
		if err == sql.ErrNoRows {
			err = s.DB.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM content_sources WHERE type='repo' AND checked_at<>'')").Scan(&ready)
		}
		metadata.SchemaType = "SoftwareSourceCode"
		exists = slug != ""
		canonical = "/" + slug + "/"
		for _, k := range []string{"commit", "page", "path", "ref", "tab"} {
			if v := args.Get(k); v != "" {
				query.Set(k, v)
				noindex = true
			}
		}
	case len(parts) == 2 && parts[0] == "Video" && videoPageID.MatchString(parts[1]):
		var tests string
		err = s.DB.QueryRowContext(ctx, "SELECT title,description,cover,COALESCE(published_at,''),duration FROM videos WHERE bvid=?", parts[1]).Scan(&metadata.Title, &metadata.Description, &metadata.Cover, &metadata.Published, &metadata.Duration)
		exists = err == nil
		metadata.SchemaType = "VideoObject"
		if err == sql.ErrNoRows {
			err = s.DB.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM video_meta WHERE `key`='last_success' AND value<>''), COALESCE((SELECT value FROM video_meta WHERE `key`='test_videos'),'[]')").Scan(&ready, &tests)
		}
		if err == nil && !exists {
			var extras []struct {
				BVID                                   string
				Title, Description, Cover, PublishedAt string
				Duration                               int
			}
			err = json.Unmarshal([]byte(tests), &extras)
			for _, v := range extras {
				if v.BVID == parts[1] {
					metadata = projectMetadata{Title: v.Title, Description: v.Description, Cover: v.Cover, Published: v.PublishedAt, Duration: v.Duration, SchemaType: "VideoObject"}
					exists = true
					break
				}
			}
		}
	case len(parts) == 3 && parts[0] == "Video" && parts[1] == "collection" && parts[2] != "":
		if s.Video != nil {
			var library map[string]any
			library, err = s.Video.Store.Library(ctx, true)
			if err == nil {
				exists, ready = collectionPage(library, parts[2])
			}
		}
	default:
		w.WriteHeader(http.StatusNotFound)
		return
	}
	if err != nil || (!exists && !ready) {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	if !exists {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	s.serveProjectPage(w, r, parts[0], canonical, query, noindex, metadata)
}

// The Video navigation groups unassigned videos into the synthetic "other" series.
func collectionPage(library map[string]any, id string) (bool, bool) {
	groups, ok := library["collections"].([]any)
	if !ok || library["collectionsUpdatedAt"] == nil {
		return false, false
	}
	grouped := map[string]bool{}
	for _, raw := range groups {
		g, _ := raw.(map[string]any)
		if g["kind"] != "series" || g["id"] == "other" {
			continue
		}
		if g["id"] == id {
			return true, true
		}
		members, _ := g["bvids"].([]any)
		for _, v := range members {
			if key, ok := v.(string); ok {
				grouped[key] = true
			}
		}
	}
	if id == "other" {
		videos, _ := library["videos"].([]map[string]any)
		for _, v := range videos {
			key, _ := v["bvid"].(string)
			if !grouped[key] {
				return true, true
			}
		}
	}
	return false, library["updatedAt"] != nil
}
