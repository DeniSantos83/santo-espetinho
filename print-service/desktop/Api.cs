using System;
using System.IO;
using System.Net;
using System.Text;
using System.Web.Script.Serialization;
using System.Threading.Tasks;
using System.Security.Cryptography;
using Microsoft.Win32;

sealed class Item {public string nome{get;set;} public string obs{get;set;} public int quantidade{get;set;}}
sealed class Order {
    public long id{get;set;}
    public string mesa{get;set;} public string hora{get;set;} public string setor{get;set;}
    public string operador{get;set;} public string tentativa{get;set;}
    public bool copia{get;set;} public Item[] itens{get;set;}
}
sealed class Entry {
    public long id{get;set;} public string mesa{get;set;} public string setor{get;set;}
    public string criado{get;set;} public bool aberta{get;set;} public string estado{get;set;}
    public override string ToString() {
        string label;
        switch(estado) {
            case "windows":label="Enviado ao Windows";break;
            case "processando":label="Sem confirmação";break;
            case "manual":label="Entrega manual";break;
            case "fila":label="Na fila";break;
            case "expirado":label="Expirado";break;
            default:label="Falha";break;
        }
        return DateTimeOffset.Parse(criado).LocalDateTime.ToString("HH:mm")+"      #"+id+"      Mesa "+mesa+
            "      •      "+setor.ToUpperInvariant()+"      •      "+label+(aberta?"":"   (encerrada)");
    }
}
static class Api {
    public static Task<T> Call<T>(string method,object payload) {
        return Task.Run(()=>{
            var json=new JavaScriptSerializer();
            var req=(HttpWebRequest)WebRequest.Create(Build.Url+"/rest/v1/rpc/"+method);
            req.AllowAutoRedirect=false;
            req.Method="POST"; req.Timeout=9000; req.ReadWriteTimeout=9000;
            req.Headers["apikey"]=Build.PublicKey;
            req.ContentType="application/json";
            byte[] data=Encoding.UTF8.GetBytes(json.Serialize(payload));
            req.ContentLength=data.Length;
            using(var output=req.GetRequestStream()) output.Write(data,0,data.Length);
            using(var res=(HttpWebResponse)req.GetResponse())
            using(var reader=new StreamReader(res.GetResponseStream())) {
                string value=reader.ReadToEnd();
                return String.IsNullOrWhiteSpace(value)||value=="null" ? default(T) : json.Deserialize<T>(value);
            }
        });
    }
}
static class Settings {
    const string Path=@"HKEY_CURRENT_USER\Software\NovaEspetaria\Central2";
    public const string Run=@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run";
    public const string App="CentralEspetaria";
    public static string Get(string name) {return Registry.GetValue(Path,name,"") as string??"";}
    public static void Save(string name,string value) { Registry.SetValue(Path,name,value); }
    public static void Store(string token) {
        Save("access",Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(token),null,DataProtectionScope.CurrentUser)));
    }
    public static string Load() {
        try {return Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(Get("access")),null,DataProtectionScope.CurrentUser));}
        catch {return "";}
    }
}
