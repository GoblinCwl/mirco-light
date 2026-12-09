package httpapi

import (
	"encoding/xml"
	"net/http"
	"net/url"
	"strings"
)

type workURL struct {
	Location string `xml:"loc"`
}
type workURLSet struct {
	XMLName xml.Name  `xml:"http://www.sitemaps.org/schemas/sitemap/0.9 urlset"`
	URLs    []workURL `xml:"url"`
}

func (s *Server) workSitemap(w http.ResponseWriter, r *http.Request) {
	var ready int
	if err := s.DB.QueryRowContext(r.Context(), "SELECT COUNT(*) FROM content_sources WHERE type IN ('share','repo','video') AND checked_at<>''").Scan(&ready); err != nil || ready != 3 {
		w.WriteHeader(503)
		return
	}
	rows, err := s.DB.QueryContext(r.Context(), "SELECT slug FROM content WHERE type IN ('share','repo','video') AND encrypted=0 ORDER BY slug")
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer rows.Close()
	var result workURLSet
	for rows.Next() {
		var slug string
		if err := rows.Scan(&slug); err != nil {
			w.WriteHeader(503)
			return
		}
		path := url.URL{Path: "/" + strings.Trim(slug, "/") + "/"}
		result.URLs = append(result.URLs, workURL{strings.TrimRight(s.Origin, "/") + path.String()})
	}
	if rows.Err() != nil {
		w.WriteHeader(503)
		return
	}
	data, err := xml.Marshal(result)
	if err != nil {
		w.WriteHeader(500)
		return
	}
	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=60")
	w.Write(data)
}
