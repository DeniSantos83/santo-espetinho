package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"
	"unicode"
)

var endpoint, anon string
var client = &http.Client{Timeout: 10 * time.Second}

type Item struct {
	Nome, Obs  string
	Quantidade int
}
type Pedido struct {
	Id                                     int64
	Tentativa, Setor, Mesa, Hora, Operador string
	Itens                                  []Item
	Copia                                  bool
}

func ticket(p Pedido) []byte {
	var s strings.Builder
	fmt.Fprintf(&s, "NOVA ESPETARIA BAR\n%s\n", strings.ToUpper(p.Setor))
	if p.Copia {
		s.WriteString("*** REIMPRESSAO ***\n")
	}
	fmt.Fprintf(&s, "MESA %s    PEDIDO #%d\n%s\nEnviado por: %s\n%s\n", p.Mesa, p.Id, p.Hora, p.Operador, strings.Repeat("-", 32))
	for _, i := range p.Itens {
		fmt.Fprintf(&s, "%dx %s\n", i.Quantidade, i.Nome)
		for _, o := range strings.Split(i.Obs, "|") {
			if strings.TrimSpace(o) != "" {
				fmt.Fprintf(&s, "  > %s\n", strings.TrimSpace(o))
			}
		}
	}
	// O texto de entrada nunca pode enviar comandos ESC/POS.
	var b bytes.Buffer
	b.WriteString("\x1b@")
	for _, r := range s.String() {
		if r == '\n' || (r >= 32 && r < 127) {
			b.WriteByte(byte(r))
			continue
		}
		r = unicode.ToLower(r)
		if idx := strings.IndexRune("áàâãäéêèëíìîïóôòõöúüùûç", r); idx >= 0 {
			b.WriteByte("aaaaaeeeeiiiiooooouuuuc"[idx/2])
		} else {
			b.WriteByte(' ')
		}
	}
	b.WriteString("\n\n\n\n\n\x1dV\x01")
	return b.Bytes()
}
func rpc(args map[string]any) (*Pedido, error) {
	raw, _ := json.Marshal(args)
	req, err := http.NewRequest("POST", endpoint+"/rest/v1/rpc/central_pos", bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("apikey", anon)
	req.Header.Set("Content-Type", "application/json")
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode >= 400 {
		return nil, fmt.Errorf("HTTP %d", res.StatusCode)
	}
	var p *Pedido
	if res.StatusCode == 204 {
		return nil, nil
	}
	err = json.NewDecoder(res.Body).Decode(&p)
	return p, err
}
func main() {
	in := bufio.NewScanner(os.Stdin)
	ask := func(q string) string {
		fmt.Print(q + " ")
		if !in.Scan() {
			os.Exit(0)
		}
		return strings.TrimSpace(in.Text())
	}
	fmt.Println("NOVA ESPETARIA BAR | Central USB - deixe esta janela aberta")
	printers := map[string]string{}
	setores := []string{}
	for _, s := range []string{"churrasqueira", "cozinha"} {
		name := ask("Nome EXATO da impressora no Windows para " + s + " (Enter para pular):")
		if name == "" {
			continue
		}
		if strings.EqualFold(name, printers["churrasqueira"]) {
			fmt.Println("Fila ja usada. Cozinha desativada.")
			continue
		}
		err := imprimir(name, ticket(Pedido{Setor: s, Mesa: "TESTE", Operador: "Central", Itens: []Item{{Nome: "TESTE - NAO PREPARAR", Quantidade: 1}}}))
		if err != nil {
			fmt.Println("Erro no teste:", err)
			continue
		}
		if strings.EqualFold(ask("Saiu o teste legivel na impressora certa? (S/N)"), "s") {
			printers[s] = name
			setores = append(setores, s)
		}
	}
	if len(setores) == 0 {
		ask("Sem impressoras ativas. Pressione Enter para sair.")
		return
	}
	for {
		key := ask("Cole o codigo de Impressoras no painel de mesas e pressione Enter:")
		if len(key) != 36 {
			continue
		}
		conectado := false
		for {
			args := map[string]any{"p_chave": key, "p_setores": setores}
			p, err := rpc(args)
			if err != nil {
				fmt.Println("Falha na central:", err, "Confira o historico antes de reimprimir.")
				conectado = false
				if err.Error() == "HTTP 400" {
					break
				}
				time.Sleep(6 * time.Second)
				continue
			}
			if !conectado {
				fmt.Println("Conectada:", setores, "| Ctrl+C para fechar")
				conectado = true
			}
			if p == nil {
				time.Sleep(3 * time.Second)
				continue
			}
			err = imprimir(printers[p.Setor], ticket(*p))
			if err != nil {
				fmt.Println("FALHA", p.Id, err)
			} else {
				fmt.Println("Enviado ao Windows:", p.Setor, p.Id)
			}
			args["p_id"] = p.Id
			args["p_tentativa"] = p.Tentativa
			args["p_ok"] = err == nil
			if _, e := rpc(args); e != nil {
				fmt.Println("Sem confirmacao no sistema. Confira o pedido", p.Id)
			}
		}
	}
}
