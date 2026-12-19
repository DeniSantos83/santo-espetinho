using System;
using System.Web.Script.Serialization;
using System.Text;
using System.Linq;

static class TestDesktop {
    static void Main() {
        var json=new JavaScriptSerializer();
        var pedido=json.Deserialize<Order>(@"{""id"":7,""mesa"":""2"",""setor"":""cozinha"",""itens"":[{""nome"":""Feijão"",""quantidade"":3,""obs"":""Sem sal | quente\u001b""}],""copia"":true}");
        string papel=Encoding.ASCII.GetString(Raw.Ticket(pedido));
        foreach(string esperado in new[]{"COZINHA","MESA 2","REIMPRESSAO","3x Feijao","> Sem sal","> quente"})
            if(!papel.Contains(esperado))throw new Exception(esperado);
        if(papel.Count(ch=>ch==27)!=1) throw new Exception("Comando inesperado");
        var fila=json.Deserialize<Entry[]>(@"[{""id"":7,""mesa"":""2"",""setor"":""cozinha"",""criado"":""2026-12-18T12:11:00+00:00"",""estado"":""windows"",""aberta"":true}]");
        if(!fila[0].ToString().Contains("Enviado ao Windows"))throw new Exception("Histórico");
        var d=new Device{Service=true,Offline=true};
        if(d.Ready)throw new Exception("Offline");
        d.Offline=false;
        if(!d.Ready)throw new Exception("Online");
        d.Problem="Sem rede";
        if(d.Ready)throw new Exception("Sem rede");
        var antigo=Settings.Get("access");
        Settings.Store("teste-local");
        if(Settings.Load()!="teste-local")throw new Exception("Autorização");
        Settings.Save("access",antigo);
        Console.WriteLine("Central gráfica OK");
    }
}
