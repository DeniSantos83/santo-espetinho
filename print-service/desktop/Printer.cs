using System;
using System.Collections.Generic;
using System.Globalization;
using System.Management;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.ComponentModel;

sealed class Device {
    public string Name, Port, Address, Problem;
    public bool Offline, Paused, Service;
    public int Jobs, Tcp;
    public bool Ready {get {return Service && !Offline && !Paused && Problem==null;}}
    public string Status {
        get {
            if (!Service) return "Serviço de impressão parado";
            if (Offline) return "Offline no Windows";
            if (Paused) return "Fila pausada";
            return Problem ?? (Tcp>0 ? "Conectada" : "Disponível no Windows");
        }
    }
    public string Details {
        get {return Name+"\nPorta do Windows: "+Port+"\n"+
            (Tcp>0 ? "Rede: "+Address+"  •  TCP "+Tcp+"\n" : "")+
            "Serviço de impressão: "+(Service?"ativo":"parado")+"\nTrabalhos na fila: "+Jobs+
            "\nEstado: "+Status+(Problem!=null?"\n"+Problem:"");}
    }
    static ManagementObjectCollection Query(string sql) {
        using(var search=new ManagementObjectSearcher(sql))
            return search.Get();
    }
    public static List<string> Names() {
        var names=new List<string>();
        foreach(ManagementObject p in Query("SELECT Name FROM Win32_Printer"))
            names.Add((string)p["Name"]);
        names.Sort();
        return names;
    }
    public static Device Check(string name) {
        var d=new Device{Name=name};
        foreach(ManagementObject service in Query("SELECT State FROM Win32_Service WHERE Name='Spooler'"))
            d.Service=(string)service["State"]=="Running";
        if (!d.Service) return d;
        foreach(ManagementObject p in Query("SELECT Name,PortName,WorkOffline,PrinterStatus,PrinterState,DetectedErrorState FROM Win32_Printer")) {
            if ((string)p["Name"]!=name) continue;
            d.Port=(string)p["PortName"];
            d.Offline=Convert.ToBoolean(p["WorkOffline"]);
            d.Paused=(Convert.ToUInt32(p["PrinterState"]) & 1)!=0;
            int error=Convert.ToInt32(p["DetectedErrorState"]);
            if (error==4 || error>=6 || Convert.ToInt32(p["PrinterStatus"])==7)
                d.Problem="Verifique papel, tampa e conexão";
            break;
        }
        if (d.Port==null) {d.Problem="Impressora não encontrada";return d;}
        foreach(ManagementObject job in Query("SELECT Name,StatusMask FROM Win32_PrintJob")) {
            if (!((string)job["Name"]).StartsWith(name+",",StringComparison.OrdinalIgnoreCase)) continue;
            d.Jobs++;
            if ((Convert.ToUInt32(job["StatusMask"]) & 0x63)!=0) d.Problem="Confira a fila no Windows";
        }
        foreach(ManagementObject port in Query("SELECT Name,HostAddress,PortNumber FROM Win32_TCPIPPrinterPort")) {
            if ((string)port["Name"]!=d.Port) continue;
            d.Address=(string)port["HostAddress"];
            d.Tcp=Convert.ToInt32(port["PortNumber"]);
            if (d.Tcp<=0) break;
            try {
                using(var socket=new TcpClient()) {
                    if (!socket.ConnectAsync(d.Address,d.Tcp).Wait(1800)) d.Problem="Sem resposta na rede";
                }
            } catch {d.Problem="Sem conexão com a impressora";}
            break;
        }
        return d;
    }
    public void Resume() {
        foreach(ManagementObject p in Query("SELECT * FROM Win32_Printer")) {
            if ((string)p["Name"]!=Name) continue;
            if (Offline) {p["WorkOffline"]=false; p.Put();}
            if (Paused && Convert.ToUInt32(p.InvokeMethod("Resume",null))!=0)
                throw new InvalidOperationException();
            return;
        }
        throw new InvalidOperationException();
    }
}

static class Raw {
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
    struct Doc {public string Title,File,Type;}
    [DllImport("winspool.drv",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool OpenPrinter(string name,out IntPtr h,IntPtr options);
    [DllImport("winspool.drv",CharSet=CharSet.Unicode,SetLastError=true)] static extern int StartDocPrinter(IntPtr h,int level,ref Doc doc);
    [DllImport("winspool.drv",SetLastError=true)] static extern bool StartPagePrinter(IntPtr h);
    [DllImport("winspool.drv",SetLastError=true)] static extern bool WritePrinter(IntPtr h,byte[] data,int size,out int written);
    [DllImport("winspool.drv",SetLastError=true)] static extern bool EndPagePrinter(IntPtr h);
    [DllImport("winspool.drv",SetLastError=true)] static extern bool EndDocPrinter(IntPtr h);
    [DllImport("winspool.drv")] static extern bool AbortPrinter(IntPtr h);
    [DllImport("winspool.drv")] static extern bool ClosePrinter(IntPtr h);

    public static byte[] Ticket(Order order) {
        var text=new StringBuilder("NOVA ESPETARIA BAR\n");
        text.AppendLine(order.setor.ToUpperInvariant());
        if(order.copia) text.AppendLine("*** REIMPRESSAO ***");
        text.AppendLine("MESA "+order.mesa+"    PEDIDO #"+order.id);
        text.AppendLine(order.hora).AppendLine("Enviado por: "+order.operador).AppendLine(new string('-',32));
        foreach(var item in order.itens) {
            text.AppendLine(item.quantidade+"x "+item.nome);
            foreach(string obs in (item.obs??"").Split('|'))
                if(obs.Trim()!="") text.AppendLine("  > "+obs.Trim());
        }
        var clean=new StringBuilder("\u001b@");
        foreach(char ch in text.ToString().Normalize(NormalizationForm.FormD))
            if(ch=='\n' || (ch>=' ' && ch<127)) clean.Append(ch);
        return Encoding.ASCII.GetBytes(clean.Append("\n\n\n\n\n\u001dV\u0001").ToString());
    }
    public static void Send(string name,Order order) {
        var data=Ticket(order);
        var doc=new Doc{Title="Nova Espetaria - "+order.setor+" #"+order.id,Type="RAW"};
        IntPtr h;
        if (!OpenPrinter(name,out h,IntPtr.Zero)) throw new Win32Exception();
        try {
            if(StartDocPrinter(h,1,ref doc)==0) throw new Win32Exception();
            try {
                int n;
                if(!StartPagePrinter(h) || !WritePrinter(h,data,data.Length,out n) || n!=data.Length ||
                   !EndPagePrinter(h) || !EndDocPrinter(h)) throw new Win32Exception();
            } catch {AbortPrinter(h);throw;}
        } finally {ClosePrinter(h);}
    }
}
