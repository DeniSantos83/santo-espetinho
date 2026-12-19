using System;
using System.Drawing;
using System.Windows.Forms;
using System.Threading;
using System.Threading.Tasks;
using System.Linq;
using System.Collections.Generic;
using System.Media;
using System.Net;
using System.Diagnostics;
using Microsoft.Win32;
using System.IO;

sealed class Central : Form {
    static readonly Color Orange=Color.FromArgb(196,68,12);
    readonly string[] sectors={"churrasqueira","cozinha"};
    readonly ComboBox[] choices=new ComboBox[2];
    readonly Label[] status=new Label[2];
    readonly string[] active=new string[2];
    readonly bool[] healthy=new bool[2];
    readonly List<Panel> cards=new List<Panel>();
    readonly NotifyIcon tray=new NotifyIcon();
    readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer{Interval=3000};
    readonly ListBox history=new ListBox();
    readonly TextBox code=new TextBox();
    readonly CheckBox auto=new CheckBox(),light=new CheckBox(),sound=new CheckBox();
    readonly Panel area=new Panel();
    Label connection,notice;
    string key="";
    bool busy,closing,connected;
    int cycle;
    DateTime lastBeep=DateTime.MinValue;
    static void Tell(string s) {MessageBox.Show(s,"Central de Impressão");}
    static bool Confirm(string s) {
        return MessageBox.Show(s,"Central de Impressão",MessageBoxButtons.YesNo,
            MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes;
    }
    static T Put<T>(Control parent,T target,int x,int y,int w,int h,string text,int size=10,bool bold=false) where T:Control {
        target.SetBounds(x,y,w,h);
        target.Font=new Font("Segoe UI",size,bold?FontStyle.Bold:FontStyle.Regular);
        target.Text=text;
        parent.Controls.Add(target);
        return target;
    }
    static Label TextAt(Control p,string s,int x,int y,int w,int h=24,int size=10,bool bold=false) {
        return Put(p,new Label{TextAlign=ContentAlignment.MiddleLeft,AutoEllipsis=true},x,y,w,h,s,size,bold);
    }
    static Button Btn(Control p,string s,int x,int y,int w,Action click,bool primary=false) {
        var b=Put(p,new Button{FlatStyle=FlatStyle.Flat,BackColor=primary?Orange:Color.FromArgb(57,69,85),
            ForeColor=Color.White,Cursor=Cursors.Hand},x,y,w,36,s,10,true);
        b.FlatAppearance.BorderSize=0;
        b.Click+=(o,e)=>click();
        return b;
    }
    Panel Card(int x,int y,int w,int h) {
        var panel=new Panel();
        area.Controls.Add(panel);panel.SetBounds(x,y,w,h);cards.Add(panel);return panel;
    }
    void Theme() {
        bool day=light.Checked;
        BackColor=day?Color.FromArgb(238,241,245):Color.FromArgb(15,21,30);
        ForeColor=day?Color.FromArgb(25,34,46):Color.White;
        foreach(var card in cards)card.BackColor=day?Color.White:Color.FromArgb(30,40,55);
        history.BackColor=cards.Last().BackColor; history.ForeColor=ForeColor;
        cards[0].BackColor=Color.FromArgb(19,26,36);cards[0].ForeColor=Color.White;
    }
    void Alert(string text) {
        notice.Text=text;
        if((DateTime.Now-lastBeep).TotalSeconds<30)return;
        lastBeep=DateTime.Now;
        if(sound.Checked) SystemSounds.Exclamation.Play();
        if(!Visible)tray.ShowBalloonTip(5000,Text,text,ToolTipIcon.Warning);
    }
    void RestoreWindow() {
        Show();WindowState=FormWindowState.Normal;Activate();
    }
    void ExitApp() {
        if(busy){Tell("Aguarde a verificação ou impressão terminar e tente novamente.");return;}
        if(!Confirm("Encerrar a central? O recebimento de pedidos será interrompido."))return;
        closing=true;timer.Stop();tray.Visible=false;tray.Dispose();Close();
    }
    public Central(bool demo) {

        Text="Nova Espetaria Bar • Central de Impressão 2.0";
        StartPosition=FormStartPosition.CenterScreen;
        ClientSize=new Size(868,684);MinimumSize=new Size(640,490);
        AutoScroll=true;MaximizeBox=false;AutoScaleMode=AutoScaleMode.None;
        area.Size=ClientSize;Controls.Add(area);
        var header=Card(0,0,868,80);
        var logo=new PictureBox {SizeMode=PictureBoxSizeMode.Zoom};
        using(var stream=typeof(Central).Assembly.GetManifestResourceStream("logo.png"))
        using(var img=Image.FromStream(stream)) logo.Image=new Bitmap(img);
        logo.SetBounds(16,4,94,72);header.Controls.Add(logo);
        TextAt(header,"Central de Impressão",124,10,345,34,18,true);
        connection=TextAt(header,"Aguardando autorização",126,44,466,25,10,true);
        Btn(header,"Minimizar",594,22,132,()=>{WindowState=FormWindowState.Minimized;});
        Btn(header,"Encerrar",738,22,110,ExitApp);
        var access=Card(20,94,828,64);
        TextAt(access,"Vincular computador",16,4,220,26,11,true);
        TextAt(access,"Código de Impressoras no site",16,30,240);
        Put(access,code,260,19,284,28,"");code.UseSystemPasswordChar=true;
        Btn(access,"Autorizar",556,14,116,Authorize,true);
        Btn(access,"Atualizar listas",684,14,130,RefreshNames);
        for(int i=0;i<2;i++) MakePrinter(i);
        var panel=Card(20,369,828,217);
        TextAt(panel,"Últimos pedidos",16,10,230,30,14,true);
        TextAt(panel,"Até 50 envios nas últimas 24 horas",228,13,320);
        Btn(panel,"Reimprimir seleção",620,9,192,Reprint);
        Put(panel,history,17,54,794,124,"",10);
        history.BorderStyle=BorderStyle.None;history.HorizontalScrollbar=true;
        TextAt(panel,"“Enviado ao Windows” confirma o envio à fila. Confira o papel antes de reimprimir.",16,181,798,26,10);
        notice=TextAt(area,"Selecione uma impressora em cada setor e clique em Testar e salvar.",22,592,824,30,10,true);
        Put(area,auto,22,630,223,35,"Iniciar com o Windows");
        Put(area,sound,248,630,165,35,"Alerta sonoro");
        Put(area,light,424,630,135,35,"Tema claro");
        Btn(area,"Abrir impressoras do Windows",566,630,282,()=>Open("ms-settings:printers"));
        light.Checked=Settings.Get("theme")=="light";sound.Checked=Settings.Get("sound")!="off";
        auto.Checked=Registry.GetValue(Settings.Run,Settings.App,null)!=null;
        auto.CheckedChanged+=Startup;
        light.CheckedChanged+=(o,e)=>{Theme();Settings.Save("theme",light.Checked?"light":"dark");};
        sound.CheckedChanged+=(o,e)=>Settings.Save("sound",sound.Checked?"on":"off");
        Theme();
        if(demo)return;
        tray.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath)??SystemIcons.Application;
        Icon=tray.Icon;tray.Text="Espetaria • Central de Impressão";
        var menu=new ContextMenuStrip();
        menu.Items.Add("Abrir central",null,(o,e)=>RestoreWindow());
        menu.Items.Add("Encerrar",null,(o,e)=>ExitApp());
        tray.ContextMenuStrip=menu;tray.DoubleClick+=(o,e)=>RestoreWindow();tray.Visible=true;
        Resize+=(o,e)=>{if(WindowState==FormWindowState.Minimized)Hide();};
        FormClosing+=(o,e)=>{
            if(!closing && e.CloseReason==CloseReason.UserClosing) {
                e.Cancel=true;Hide();tray.ShowBalloonTip(3500,Text,"A central continua ativa. Clique duas vezes no ícone para abrir.",ToolTipIcon.Info);
            }
        };
        key=Settings.Load();
        Shown+=(o,e)=>{RefreshNames();timer.Start();};
        timer.Tick+=(o,e)=>Poll();
    }
    static void Open(string target) {
        try {Process.Start(new ProcessStartInfo(target){UseShellExecute=true});}
        catch {Tell("Abra Configurações > Impressoras e scanners no Windows.");}
    }
    void Startup(object sender,EventArgs e) {
        try {
            using(var run=Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run")) {
                if(auto.Checked)run.SetValue(Settings.App,"\""+Application.ExecutablePath+"\"");
                else run.DeleteValue(Settings.App,false);
            }
        } catch {
            auto.CheckedChanged-=Startup;auto.Checked=!auto.Checked;auto.CheckedChanged+=Startup;
            Tell("O Windows não permitiu alterar a inicialização.");
        }
    }
    void MakePrinter(int i) {
        var card=Card(20+i*422,172,406,183);
        TextAt(card,i==0?"Churrasqueira":"Cozinha",15,8,222,32,14,true);
        Btn(card,"Desativar",284,9,106,()=>Disable(i));
        choices[i]=Put(card,new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList},16,52,374,28,"",11);
        status[i]=TextAt(card,"Sem configuração",16,85,374,30,10,true);
        Btn(card,"Testar e salvar",16,127,179,()=>Test(i),true);
        Btn(card,"Diagnosticar",206,127,184,()=>Diagnose(i));
        choices[i].SelectionChangeCommitted+=(o,e)=>{
            if(choices[i].Text!=active[i])status[i].Text="Seleção pendente. Teste para aplicar.";
        };
    }
    void Disable(int i) {
        if(busy || !Confirm("Parar de receber pedidos da "+sectors[i]+" neste computador?"))return;
        active[i]="";healthy[i]=false;Settings.Save(sectors[i],"");
        choices[i].SelectedIndex=-1;status[i].Text="Desativada";cycle=0;Poll();
    }
    async void RefreshNames() {
        if(busy)return;
        busy=true;
        try {
            var names=await Task.Run(()=>Device.Names());
            for(int i=0;i<2;i++) {
                active[i]=Settings.Get(sectors[i]);
                choices[i].Items.Clear();
                choices[i].Items.AddRange(names.ToArray());
                choices[i].SelectedItem=names.Find(n=>String.Equals(n,active[i]==""?sectors[i]:active[i],StringComparison.OrdinalIgnoreCase));
                status[i].Text=active[i]==""?"Desativada • teste para ativar":"Verificando…";
            }
            if(key!="") notice.Text="Autorização salva neste usuário do Windows.";
        }catch {Alert("Não foi possível listar as impressoras. Confira o serviço de impressão.");}
        finally {busy=false;}
        cycle=0;Poll();
    }
    async void Test(int i) {
        if(busy){Tell("Verificação em andamento. Tente novamente em instantes.");return;}
        string name=choices[i].Text;
        if(name==""){Tell("Escolha uma impressora na lista.");return;}
        if(String.Equals(name,active[1-i],StringComparison.OrdinalIgnoreCase)){Tell("Esta impressora já atende o outro setor.");return;}
        busy=true;
        try {
            var d=await Task.Run(()=>Device.Check(name));
            if(!d.Ready){Tell(d.Details);return;}
            if(d.Port=="PORTPROMPT:" || d.Port=="FILE:" || d.Port=="nul:"){Tell("Escolha uma impressora térmica física.");return;}
            await Task.Run(()=>Raw.Send(name,new Order{setor=sectors[i],hora=DateTime.Now.ToString("HH:mm"),mesa="TESTE",operador="Central",itens=new[]{new Item{nome="TESTE - NAO PREPARAR",quantidade=1}}}));
            if(!Confirm("O teste saiu legível na "+sectors[i]+"? Confirme para salvar."))return;
            Settings.Save(sectors[i],name);active[i]=name;healthy[i]=true;
            notice.Text="Impressora salva. "+(key==""?"Cole o código gerado no site e clique em Autorizar.":"");
        }catch(Exception e){Tell("Falha no teste. Confira a fila e o papel. "+e.Message);}
        finally {busy=false;cycle=0;Poll();}
    }
    async void Diagnose(int i) {
        if(busy){Tell("Aguarde a verificação terminar.");return;}
        string name=choices[i].Text;
        if(name==""){Open("ms-settings:printers");return;}
        busy=true;
        try {
            var d=await Task.Run(()=>Device.Check(name));
            if(!d.Service) {
                if(Confirm("O serviço de impressão está parado. Abrir Serviços para iniciar o Spooler de Impressão?")) Open("services.msc");
            } else if(d.Offline || d.Paused) {
                if(Confirm(d.Details+"\n\nColocar online e retomar a fila? Trabalhos pendentes podem sair imediatamente."))
                    await Task.Run(()=>d.Resume());
            } else Tell(d.Details);
        }catch {Tell("Confira a fila nas configurações do Windows. A correção pode exigir permissão de administrador.");}
        finally {busy=false;cycle=0;Poll();}
    }
    async void Authorize() {
        if(busy){Tell("Aguarde a verificação terminar.");return;}
        Guid invite;
        if(!Guid.TryParse(code.Text.Trim(),out invite)){Tell("Cole o código da Central 2.0 gerado no painel de mesas.");return;}
        busy=true;code.Clear();
        try {
            var token=await Api.Call<string>("ativar_central_pos",new {p_codigo=invite.ToString()});
            Guid.Parse(token);Settings.Store(token);key=token;
            notice.Text="Computador autorizado. Mantenha a central aberta ou minimizada.";
        } catch {Tell("Não foi possível autorizar. Confira a internet e gere um novo código da Central 2.0.");}
        finally {busy=false;cycle=0;Poll();}
    }
    void ShowHistory(Entry[] rows) {
        var selected=history.SelectedItem as Entry;
        history.BeginUpdate();history.Items.Clear();
        foreach(var row in rows) {
            history.Items.Add(row);
            if(selected!=null && row.id==selected.id)history.SelectedItem=row;
        }
        history.EndUpdate();
    }
    async void Reprint() {
        var row=history.SelectedItem as Entry;
        if(busy){Tell("Aguarde a verificação terminar.");return;}
        if(key=="" || row==null || !row.aberta || row.estado=="manual" || row.estado=="fila"){
            Tell("Selecione um pedido de impressão de comanda aberta que não esteja na fila.");return;
        }
        if(!Confirm("Reimprimir #"+row.id+" da mesa "+row.mesa+" na "+row.setor+"? Confira o papel e a fila do Windows antes de confirmar."))return;
        if(busy)return;
        busy=true;
        try {
            ShowHistory(await Api.Call<Entry[]>("historico_central_pos",new {p_chave=key,p_copia=row.id}));
            notice.Text="Cópia solicitada. Confira a saída do papel.";
        } catch {Tell("Confira o histórico antes de repetir. Em caso de falta de confirmação, aguarde um minuto.");}
        finally {busy=false;}
    }
    void State(string label,bool ok) {
        connection.Text=label;connection.ForeColor=ok?Color.LightGreen:Color.SandyBrown;
    }
    async Task Check(int i) {
        var name=active[i];
        if(String.IsNullOrEmpty(name))return;
        string result;
        bool ready=false;
        try {
            var d=await Task.Run(()=>Device.Check(name));
            ready=d.Ready;
            result=d.Status+(d.Address!=null?"  •  "+d.Address:"")+"  •  Fila: "+d.Jobs;
        }catch {result="Não foi possível verificar "+name;}
        status[i].Text=choices[i].Text!=name?"Ativa: "+name+" • "+result:result;
        status[i].ForeColor=ready?(light.Checked?Color.DarkGreen:Color.LightGreen):(light.Checked?Orange:Color.SandyBrown);
        if(ready && !healthy[i] && cycle>0)notice.Text="Comunicação restabelecida • "+sectors[i];
        if(!ready && (healthy[i] || cycle==0))Alert(sectors[i].ToUpperInvariant()+" • "+result);
        healthy[i]=ready;
    }
    async void Poll() {
        if(busy || closing)return;
        busy=true;
        try {
            if(cycle%4==0)await Task.WhenAll(Check(0),Check(1));
            bool refresh=cycle++%5==0;
            if(key==""){State("Aguardando autorização da gerência",false);return;}
            var online=sectors.Where((s,i)=>healthy[i]).ToArray();
            var job=await Api.Call<Order>("central_pos",new {p_chave=key,p_setores=online});
            if(!connected && online.Length>0)notice.Text="Central pronta. Você pode minimizar esta janela.";
            connected=true;
            State("Sistema conectado   •   "+online.Length+" de 2 setores ativos",online.Length>0);
            if(job!=null) {
                int i=Array.IndexOf(sectors,job.setor);
                bool ok=false;
                try {
                    if(i>=0 && healthy[i]){
                        await Task.Run(()=>Raw.Send(active[i],job));ok=true;
                        notice.Text="Pedido #"+job.id+" enviado ao Windows • "+job.setor;
                    }
                }catch {healthy[i]=false;cycle=0;Alert("Falha no pedido #"+job.id+". Confira a fila antes de reimprimir.");}
                try {
                    await Api.Call<object>("central_pos",new {p_chave=key,p_setores=sectors.Where((s,j)=>healthy[j]).ToArray(),
                        p_id=job.id,p_tentativa=job.tentativa,p_ok=ok});
                }catch {Alert("Pedido #"+job.id+" sem confirmação. Confira a fila antes de reimprimir.");return;}
                refresh=true;
            }
            if(refresh)ShowHistory(await Api.Call<Entry[]>("historico_central_pos",new {p_chave=key}));
        }catch(WebException e) {
            var response=e.Response as HttpWebResponse;
            string reason="";
            if(response!=null) {
                try {using(var reader=new StreamReader(response.GetResponseStream())) reason=reader.ReadToEnd();}
                catch(IOException) {}
            }
            if(reason.Contains("Pareamento inválido") || reason.Contains("Central não autorizada")) {
                key="";Settings.Save("access","");history.Items.Clear();
                State("Autorização inválida. Gere um novo código.",false);
                Alert("Solicite à gerência uma nova autorização.");
            } else Disconnected();
            if(response!=null)response.Dispose();
        }catch {Disconnected();}
        finally {busy=false;}
    }
    void Disconnected() {
        State("Sem comunicação • tentando novamente…",false);
        if(connected || cycle==1)Alert("Confira a conexão com a internet. A central tentará reconectar.");
        connected=false;
    }
    [STAThread] static void Main() {
        ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first;
        using(var mutex=new Mutex(true,"Local\\NovaEspetariaCentral2",out first)){
            if(!first){Tell("A central já está aberta. Procure o ícone ao lado do relógio.");return;}
            Application.Run(new Central(false));
        }
    }
}
