package main

import (
	"net"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"
)

// Registro de los equipos de la red que intentan entrar, para mostrarlo en "Conectar".
// Si un celular no aparece acá, el pedido ni siquiera llegó a la PC (firewall, antivirus u otra red).
type visitor struct {
	IP     string `json:"ip"`
	Device string `json:"device"`
	Status string `json:"status"`
	Ago    int    `json:"ago"` // segundos desde el último pedido
	Live   bool   `json:"live"`
	seen   time.Time
	open   int
}

var (
	visitMu  sync.Mutex
	visitors = map[string]*visitor{}
)

func deviceName(agent string) string {
	for _, d := range [][2]string{{"iPhone", "iPhone"}, {"iPad", "iPad"}, {"Android", "Android"}, {"Windows", "PC con Windows"}, {"Mac", "Mac"}} {
		if strings.Contains(agent, d[0]) {
			return d[1]
		}
	}
	return "Otro equipo"
}

// visit anota el pedido; open = 1 al abrir la conexión en vivo y -1 al cerrarla.
func visit(r *http.Request, status string, open int) {
	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return
	}
	visitMu.Lock()
	defer visitMu.Unlock()
	v := visitors[ip]
	if v == nil {
		if len(visitors) >= 30 {
			return
		}
		v = &visitor{IP: ip}
		visitors[ip] = v
	}
	v.Device, v.seen = deviceName(r.UserAgent()), time.Now()
	v.open += open
	if status != "" {
		v.Status = status
	}
}

func visitorList() []visitor {
	visitMu.Lock()
	defer visitMu.Unlock()
	out := []visitor{}
	for _, v := range visitors {
		c := *v
		c.Live, c.Ago = v.open > 0, int(time.Since(v.seen).Seconds())
		out = append(out, c)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Ago < out[j].Ago })
	return out
}
