import unittest
from tickets import formatar_tickets, formatar_bobina

class TicketsTest(unittest.TestCase):
    def test_separacao(self):
        itens = [
            dict(setor="churrasqueira", produto_nome="Alcatra", quantidade=2, observacao="Ponto: Ao ponto | Acompanhamento: Farofa"),
            dict(setor="cozinha", produto_nome="Macaxeira", quantidade=1),
            dict(setor="nenhum", produto_nome="Cerveja", quantidade=1),
        ]
        tickets = formatar_tickets(itens, "7", "023", "João", "20:35")
        self.assertEqual([s for s, _ in tickets], ["churrasqueira", "cozinha"])
        self.assertIn("2x Alcatra", tickets[0][1])
        self.assertIn("Ponto: Ao ponto", tickets[0][1])
        self.assertNotIn("Macaxeira", tickets[0][1])
        self.assertIn("1x Macaxeira", tickets[1][1])
        bobina = formatar_bobina(tickets)
        self.assertNotIn("Cerveja", bobina)
        self.assertEqual(bobina.count("CORTE AQUI"), 1)

    def test_setor_unico(self):
        tickets = formatar_tickets([dict(setor="cozinha", produto_nome="Batata", quantidade=1)], "1", "1", "Caixa", "20:00", 32)
        self.assertEqual(len(tickets), 1)
        self.assertNotIn("CORTE AQUI", formatar_bobina(tickets, 32))
        self.assertTrue(all(len(linha) <= 32 for linha in tickets[0][1].splitlines()))

if __name__ == "__main__":
    unittest.main()
