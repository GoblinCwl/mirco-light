package httpapi

import (
	"encoding/json"
	"fmt"
	"html"
	"regexp"
)

type projectMetadata struct {
	Title       string
	Description string
	SchemaType  string
	Cover       string
	Published   string
	Duration    int
}

var projectDisplayTags = regexp.MustCompile(`<title>[^<]*</title>|<meta (?:name|property)="(?:description|og:title|twitter:title|og:description|twitter:description|og:image:alt)" [^>]*>`)

func (m projectMetadata) apply(head []byte, canonical string, noindex bool) []byte {
	if m.Title == "" {
		return head
	}
	head = projectDisplayTags.ReplaceAll(head, nil)
	title := html.EscapeString(m.Title + " · 微光集")
	head = append(head, `<title>`+title+`</title><meta property="og:title" content="`+title+`"/><meta name="twitter:title" content="`+title+`"/>`...)
	if m.Description != "" {
		d := html.EscapeString(m.Description)
		head = append(head, `<meta name="description" content="`+d+`"/><meta property="og:description" content="`+d+`"/><meta name="twitter:description" content="`+d+`"/>`...)
	}
	if noindex || m.SchemaType == "" {
		return head
	}
	data := map[string]any{"@context": "https://schema.org", "@type": m.SchemaType, "name": m.Title, "url": canonical}
	if m.Description != "" {
		data["description"] = m.Description
	}
	if m.Cover != "" {
		data["thumbnailUrl"] = m.Cover
	}
	if m.Published != "" {
		data["uploadDate"] = m.Published
	}
	if m.Duration > 0 {
		data["duration"] = fmt.Sprintf("PT%dS", m.Duration)
	}
	raw, _ := json.Marshal(data)
	head = append(head, `<script type="application/ld+json" data-project-schema="">`...)
	head = append(head, raw...)
	return append(head, "</script>"...)
}
