package main

// Video corto (YouTube, TikTok o Instagram) al aire en pantalla dividida.

import (
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

type Video struct {
	On        bool   `json:"on"`
	Kind      string `json:"kind"`
	Layout    string `json:"layout"` // lado, mitades, chico, grande
	ID        string `json:"id"`
	Loop      bool   `json:"loop"`
	Mute      bool   `json:"mute"`
	HideThird bool   `json:"hideThird"`
	Frame     bool   `json:"frame"` // fondo y marcos
	Seq       int    `json:"seq"`
}

var (
	youtubeID = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)
	tiktokID  = regexp.MustCompile(`^[0-9]{8,25}$`)
	instaID   = regexp.MustCompile(`^[A-Za-z0-9_-]{5,40}$`)
)

// parseLink devuelve la red y el código del video. Solo arma direcciones con códigos validados.
func parseLink(raw string) (kind, id string, err error) {
	bad := errors.New("pegá el enlace de un short de YouTube, un video de TikTok o un reel de Instagram")
	raw = strings.TrimSpace(raw)
	if i := strings.Index(raw, "http"); i > 0 { // al compartir desde el celular suele venir texto delante
		raw = strings.Fields(raw[i:])[0]
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, e := url.Parse(raw)
	if e != nil {
		return "", "", bad
	}
	host := strings.TrimPrefix(strings.TrimPrefix(strings.ToLower(u.Hostname()), "www."), "m.")
	part := strings.Split(strings.Trim(u.Path, "/"), "/")
	after := func(names ...string) string {
		for i, p := range part {
			for _, n := range names {
				if p == n && i+1 < len(part) {
					return part[i+1]
				}
			}
		}
		return ""
	}
	switch host {
	case "youtube.com", "youtu.be":
		id = after("shorts", "live", "embed")
		if host == "youtu.be" {
			id = part[0]
		}
		if id == "" {
			id = u.Query().Get("v")
		}
		if youtubeID.MatchString(id) {
			return "youtube", id, nil
		}
	case "tiktok.com":
		if id = after("video"); tiktokID.MatchString(id) {
			return "tiktok", id, nil
		}
		if part[0] == "t" {
			return followShort(u.String())
		}
	case "vm.tiktok.com", "vt.tiktok.com":
		return followShort(u.String())
	case "instagram.com":
		if id = after("reel", "reels", "p", "tv"); instaID.MatchString(id) {
			return "instagram", id, nil
		}
	}
	return "", "", bad
}

// Los enlaces cortos de TikTok solo dicen a dónde redirigen.
var followShort = func(link string) (string, string, error) {
	c := http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	fail := errors.New("no pude abrir ese enlace corto de TikTok; pegá el enlace completo")
	r, err := c.Head("https://" + strings.SplitN(link, "://", 2)[1])
	if err != nil {
		return "", "", fail
	}
	r.Body.Close()
	to, err := r.Location()
	if err != nil || !strings.HasSuffix(to.Hostname(), "tiktok.com") {
		return "", "", fail
	}
	part := strings.Split(strings.Trim(to.Path, "/"), "/")
	for i, p := range part {
		if p == "video" && i+1 < len(part) && tiktokID.MatchString(part[i+1]) {
			return "tiktok", part[i+1], nil
		}
	}
	return "", "", fail
}

// se llama con mu tomado
func videoOff() {
	if !live.Video.On {
		return
	}
	live.Video.On = false
	if live.held != "" && live.OnAir == "" { // vuelve el zócalo que se había sacado
		live.OnAir = live.held
		live.Seq++
	}
	live.held = ""
}

func videoOn(link string, loop, mute, hideThird bool) error {
	kind, id, err := parseLink(link)
	if err != nil {
		return err
	}
	mu.Lock()
	defer mu.Unlock()
	if live.Screen.On {
		return errors.New("primero quitá la pantalla")
	}
	videoOff()
	live.Video = Video{On: true, Layout: live.Video.Layout, Frame: live.Video.Frame, Kind: kind, ID: id, Loop: loop, Mute: mute, HideThird: hideThird, Seq: live.Video.Seq + 1}
	if hideThird && live.OnAir != "" {
		live.held, live.OnAir = live.OnAir, ""
		live.Seq++
	}
	broadcast()
	return nil
}

// Instagram no arranca solo: se le pide a OBS un clic en el centro del video.
func videoClick() error {
	mu.Lock()
	on := live.Video.On
	// el centro del cuadro del video (igual que videoBox en call.js)
	x := map[string]int{"mitades": 1440, "chico": 1602, "grande": 960}[live.Video.Layout]
	if x == 0 {
		x = 1616
		for id, air := range live.Call.On {
			if air && live.Call.Present[id] {
				x = 960 // con invitados el video va al medio
			}
		}
	}
	mu.Unlock()
	if !on {
		return nil
	}
	return writeJSON("clic.json", map[string]any{"n": time.Now().UnixNano(), "x": x, "y": 540})
}

// setTicker cambia el texto propio de la cinta (también desde el celular).
func setTicker(text string) error {
	if r := []rune(text); len(r) > 2000 {
		text = string(r[:2000])
	}
	mu.Lock()
	defer mu.Unlock()
	for _, p := range state.Profiles {
		if p["id"] != state.Active {
			continue
		}
		extras, ok := p["extras"].(map[string]any)
		if !ok {
			extras = map[string]any{}
			p["extras"] = extras
		}
		t, ok := extras["ticker"].(map[string]any)
		if !ok {
			t = map[string]any{}
			extras["ticker"] = t
		}
		if t["text"] == text && t["source"] != "rss" {
			return nil
		}
		t["text"] = text
		if t["source"] == "rss" { // si mostraba solo noticias, ahora también lo escrito
			t["source"] = "ambos"
		}
		state.Rev++
		if err := save(); err != nil {
			return err
		}
		broadcast()
		return nil
	}
	return errors.New("no hay programa activo")
}
