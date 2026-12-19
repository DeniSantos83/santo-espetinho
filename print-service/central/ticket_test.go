package main

import (
	"strings"
	"testing"
)

func TestTicket(t *testing.T) {
	s := string(ticket(Pedido{Setor: "cozinha", Copia: true, Itens: []Item{{Nome: "Coração", Obs: "Ponto: médio | \x1b@sem sal", Quantidade: 2}}}))
	for _, word := range []string{"COZINHA", "REIMPRESSAO", "2x Coracao", "medio", "sem sal"} {
		if !strings.Contains(s, word) {
			t.Fatal(s)
		}
	}
	if strings.Count(s, "\x1b") != 1 {
		t.Fatal("controle inesperado")
	}
}
