package main

import (
	"encoding/json"
	"encoding/xml"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Clima: MET Norway (CC BY 4.0, admite uso comercial). Ciudades: OpenStreetMap Nominatim.
func base(env, def string) string {
	if v := os.Getenv(env); v != "" {
		return v
	}
	return def
}

type cached struct {
	at   time.Time
	data []byte
}

var (
	cacheMu sync.Mutex
	cache   = map[string]cached{}
	failed  = map[string]time.Time{}
	geoMu   sync.Mutex
	geoLast time.Time
)

func fetch(u string, ttl time.Duration) ([]byte, error) {
	cacheMu.Lock()
	old, ok := cache[u]
	cacheMu.Unlock()
	if ok && time.Since(old.at) < ttl {
		return old.data, nil
	}
	// Si recién falló, no se vuelve a pedir enseguida.
	cacheMu.Lock()
	failedAt := failed[u]
	cacheMu.Unlock()
	if time.Since(failedAt) < time.Minute {
		if ok && time.Since(old.at) < 3*time.Hour {
			return old.data, nil
		}
		return nil, fmt.Errorf("no disponible, se reintenta en un minuto")
	}
	req, err := http.NewRequest("GET", u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "EnVivo/0.2 (graficos para OBS)")
	res, err := (&http.Client{Timeout: 12 * time.Second}).Do(req)
	var b []byte
	if err == nil {
		defer res.Body.Close()
		if res.StatusCode != 200 {
			err = fmt.Errorf("respuesta %d", res.StatusCode)
		} else {
			b, err = io.ReadAll(io.LimitReader(res.Body, 2<<20))
		}
	}
	if err != nil {
		cacheMu.Lock()
		failed[u] = time.Now()
		cacheMu.Unlock()
		if ok && time.Since(old.at) < 3*time.Hour { // sin internet: se usa lo último un rato
			return old.data, nil
		}
		return nil, err
	}
	cacheMu.Lock()
	if len(cache) > 100 {
		cache = map[string]cached{}
	}
	cache[u] = cached{time.Now(), b}
	cacheMu.Unlock()
	return b, nil
}

type rssDoc struct {
	Title   string   `xml:"channel>title"`
	Items   []string `xml:"channel>item>title"`
	Atom    string   `xml:"title"`
	Entries []string `xml:"entry>title"`
}

// Muchos medios todavía publican en Latin-1.
func latin1(charset string, in io.Reader) (io.Reader, error) {
	switch strings.ToLower(charset) {
	case "iso-8859-1", "windows-1252", "latin1":
		b, err := io.ReadAll(in)
		r := make([]rune, len(b))
		for i, c := range b {
			r[i] = rune(c)
		}
		return strings.NewReader(string(r)), err
	}
	return nil, fmt.Errorf("codificación %s no soportada", charset)
}

func parseFeed(b []byte) (string, []string, error) {
	var d rssDoc
	dec := xml.NewDecoder(strings.NewReader(string(b)))
	dec.CharsetReader = latin1
	dec.Strict = false
	dec.Entity = xml.HTMLEntity
	if err := dec.Decode(&d); err != nil {
		return "", nil, err
	}
	title, items := d.Title, d.Items
	if len(items) == 0 {
		title, items = d.Atom, d.Entries
	}
	out := []string{}
	for _, t := range items {
		if t = strings.TrimSpace(html.UnescapeString(t)); t != "" && len(out) < 20 {
			out = append(out, t)
		}
	}
	if len(out) == 0 {
		return "", nil, fmt.Errorf("no encontré titulares")
	}
	return strings.TrimSpace(title), out, nil
}

// Solo se lee la dirección guardada en el programa activo, nunca una que llegue en el pedido.
func savedRSS() string {
	mu.Lock()
	defer mu.Unlock()
	for _, p := range state.Profiles {
		if p["id"] == state.Active {
			x, _ := p["extras"].(map[string]any)
			t, _ := x["ticker"].(map[string]any)
			s, _ := t["rss"].(string)
			return strings.TrimSpace(s)
		}
	}
	return ""
}

func extraRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/weather", func(w http.ResponseWriter, r *http.Request) {
		lat, e1 := strconv.ParseFloat(r.URL.Query().Get("lat"), 64)
		lon, e2 := strconv.ParseFloat(r.URL.Query().Get("lon"), 64)
		if e1 != nil || e2 != nil {
			http.Error(w, "ubicación inválida", 400)
			return
		}
		u := fmt.Sprintf("%s?lat=%.3f&lon=%.3f", base("ENVIVO_CLIMA", "https://api.met.no/weatherapi/locationforecast/2.0/compact"), lat, lon)
		b, err := fetch(u, 30*time.Minute)
		var d struct {
			Properties struct {
				Timeseries []struct {
					Time string
					Data struct {
						Instant struct {
							Details struct {
								Temp *float64 `json:"air_temperature"`
							}
						}
						Next struct {
							Summary struct {
								Symbol string `json:"symbol_code"`
							}
						} `json:"next_1_hours"`
					}
				}
			}
		}
		if err == nil {
			err = json.Unmarshal(b, &d)
		}
		if err != nil || len(d.Properties.Timeseries) == 0 {
			http.Error(w, "sin datos del clima", 502)
			return
		}
		// El pronóstico guardado puede tener horas viejas: se toma la que corresponde a ahora.
		ts := d.Properties.Timeseries
		now := 0
		for i := range ts {
			if t, err := time.Parse(time.RFC3339, ts[i].Time); err == nil && !t.After(time.Now()) {
				now = i
			}
		}
		if ts[now].Data.Instant.Details.Temp == nil {
			http.Error(w, "sin temperatura", 502)
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"temp": *ts[now].Data.Instant.Details.Temp, "symbol": ts[now].Data.Next.Summary.Symbol})
	})
	mux.HandleFunc("/api/cities", func(w http.ResponseWriter, r *http.Request) {
		q := strings.TrimSpace(r.URL.Query().Get("q"))
		if q == "" {
			http.Error(w, "falta la ciudad", 400)
			return
		}
		geoMu.Lock() // Nominatim pide como máximo una búsqueda por segundo
		time.Sleep(time.Until(geoLast.Add(time.Second)))
		geoLast = time.Now()
		geoMu.Unlock()
		b, err := fetch(base("ENVIVO_CIUDADES", "https://nominatim.openstreetmap.org/search")+"?format=json&limit=5&accept-language=es&q="+url.QueryEscape(q), 24*time.Hour)
		if err != nil {
			http.Error(w, "no pude buscar la ciudad", 502)
			return
		}
		w.Write(b)
	})
	mux.HandleFunc("/api/feed", func(w http.ResponseWriter, r *http.Request) {
		u := savedRSS()
		if !strings.HasPrefix(u, "http://") && !strings.HasPrefix(u, "https://") {
			http.Error(w, "no hay dirección RSS", 400)
			return
		}
		b, err := fetch(u, 5*time.Minute)
		var title string
		var items []string
		if err == nil {
			title, items, err = parseFeed(b)
		}
		if err != nil {
			http.Error(w, "no pude leer el RSS: "+err.Error(), 502)
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"title": title, "items": items})
	})
}
