"""Formatação independente de impressora, sem acesso ao banco."""
from textwrap import wrap

SETORES = ("churrasqueira", "cozinha")

def formatar_tickets(itens, mesa, pedido, operador, horario, largura=42):
    if largura not in (32, 42, 48):
        raise ValueError("Largura deve ser 32, 42 ou 48 caracteres")
    tickets = []
    for setor in SETORES:
        grupo = [i for i in itens if i["setor"] == setor]
        if not grupo:
            continue
        linhas = ["NOVA ESPETARIA BAR".center(largura),
                  setor.upper().center(largura), "-" * largura]
        for campo in (f"MESA: {mesa}", f"PEDIDO: {pedido}", f"OPERADOR: {operador}", str(horario)):
            linhas.extend(wrap(campo, largura) or [""])
        linhas.append("-" * largura)
        total = 0
        for item in grupo:
            quantidade = int(item["quantidade"])
            if quantidade <= 0:
                raise ValueError("Quantidade inválida")
            total += quantidade
            linhas.extend(wrap(f'{quantidade}x {item["produto_nome"]}', largura))
            for detalhe in (item.get("observacao") or "").split("|"):
                if detalhe.strip():
                    linhas.extend(wrap(detalhe.strip(), largura, initial_indent="  ", subsequent_indent="  "))
            linhas.append("")
        linhas.extend(["-" * largura, f"TOTAL: {total} UNIDADES", ""])
        tickets.append((setor, "\n".join(linhas)))
    return tickets

def formatar_bobina(tickets, largura=42):
    separador = "\n\n" + "-" * largura + "\n" + "CORTE AQUI".center(largura) + "\n" + "-" * largura + "\n\n"
    return separador.join(texto for _, texto in tickets)
