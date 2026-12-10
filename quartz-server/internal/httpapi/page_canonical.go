package httpapi

import (
	"bytes"
	"html"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var projectURLTags = regexp.MustCompile(`<link rel="canonical" [^>]*>|<meta property="(?:og:url|twitter:url)" [^>]*>`)

// Read the current release so a Quartz publish takes effect without restarting Go.
func (s *Server) serveProjectPage(w http.ResponseWriter, r *http.Request, section, path string, query url.Values, noindex bool, metadata projectMetadata) {
	page, err := os.ReadFile(filepath.Join(s.PublicDirectory, section, "index.html"))
	if err != nil {
		w.WriteHeader(503)
		return
	}
	dest := strings.TrimRight(s.Origin, "/") + (&url.URL{Path: path, RawQuery: query.Encode()}).String()
	end := bytes.Index(page, []byte("</head>"))
	if end < 0 {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	escaped := html.EscapeString(dest)
	head := projectURLTags.ReplaceAll(page[:end], nil)
	head = metadata.apply(head, dest, noindex)
	out := append(head, `<link rel="canonical" href="`+escaped+`"/><meta property="og:url" content="`+escaped+`"/><meta property="twitter:url" content="`+escaped+`"/>`...)
	if noindex {
		out = append(out, `<meta name="robots" content="noindex" data-project-noindex=""/>`...)
	}
	body := page[end:]
	if (section == "Repo" || section == "Video") && metadata.Title != "" {
		// The catalog and detail routes share this Quartz shell. Replace only
		// the heading and its copy-link label, preserving the nested link icon.
		start := bytes.Index(body, []byte(`<span class="article-title-copy"`))
		if start >= 0 {
			labelEnd := bytes.IndexByte(body[start:], '>')
			if labelEnd >= 0 {
				textStart := start + labelEnd + 1
				textEnd := bytes.IndexByte(body[textStart:], '<')
				if textEnd > 0 {
					original := body[textStart : textStart+textEnd]
					title := []byte(html.EscapeString(metadata.Title))
					out = append(out, body[:start]...)
					label := bytes.Replace(body[start:textStart], append([]byte("复制文章链接："), original...), append([]byte("复制文章链接："), title...), 1)
					out = append(out, label...)
					out = append(out, title...)
					body = body[textStart+textEnd:]
				}
			}
		}
	}
	out = append(out, body...)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	http.ServeContent(w, r, "index.html", time.Time{}, bytes.NewReader(out))
}
