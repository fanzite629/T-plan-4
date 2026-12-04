using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Collections;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using System.Text.RegularExpressions;

// Local capabilities only. No arbitrary process execution and no network listener.
internal sealed class ConnectorService {
    readonly string root, configPath;
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32000000 };
    internal ConnectorService(string dataRoot) { root = Path.GetFullPath(dataRoot); Directory.CreateDirectory(root); configPath = Path.Combine(root, "connectors.json"); }
    internal static string Text(IDictionary<string, object> d, string k) { object v; return d != null && d.TryGetValue(k, out v) && v != null ? Convert.ToString(v) : ""; }
    static bool Flag(IDictionary<string, object> d, string k) { object v; return d != null && d.TryGetValue(k,out v) && v is bool && (bool)v; }
    internal Dictionary<string, object> Config() { return File.Exists(configPath) ? json.Deserialize<Dictionary<string,object>>(File.ReadAllText(configPath)) : new Dictionary<string,object>(); }
    static void Atomic(string path, string text) {
        string tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        File.WriteAllText(tmp,text,new UTF8Encoding(false));
        try { if(File.Exists(path)) File.Replace(tmp,path,null); else File.Move(tmp,path); }
        finally { if(File.Exists(tmp)) File.Delete(tmp); }
    }
    void Audit(string action,string path) {
        File.AppendAllText(Path.Combine(root,"connector-audit.jsonl"),json.Serialize(new { at=DateTimeOffset.Now.ToString("o"), action=action, path=path })+"\n",new UTF8Encoding(false));
    }
    internal object Status() {
        var config=Config();
        string exe=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"TPlan.Connectors.exe");
        var entry=new { command=exe, args=new string[0] };
        return new { config=config, mcp=new { mcpServers=new Dictionary<string,object>{{"tplan-local",entry}} },
            codex="[mcp_servers.tplan-local]\ncommand = '"+exe.Replace("\\","/")+"'\n",
            audit=File.Exists(Path.Combine(root,"connector-audit.jsonl")) ? File.ReadLines(Path.Combine(root,"connector-audit.jsonl")).Reverse().Take(12).ToArray() : new string[0] };
    }
    internal object ChooseVault(string path) {
        if(!Directory.Exists(path)) throw new IOException("知识库目录不存在");
        NoLinks(Path.GetFullPath(path));
        var c=Config(); c["vaultRoot"]=Path.GetFullPath(path); c["vaultRead"]=true; c["vaultWrite"]=false;
        Atomic(configPath,json.Serialize(c)); Audit("选择知识库",path); return Status();
    }
    internal object Configure(Dictionary<string,object> input) {
        var c=Config();
        foreach(string key in new[]{"vaultRead","vaultWrite","shareActivity","shareConversations","allowHandoffs"}) if(input.ContainsKey(key)) c[key]=Flag(input,key);
        if(Flag(input,"disconnectVault")) { c.Remove("vaultRoot"); c["vaultRead"]=false; c["vaultWrite"]=false; }
        Atomic(configPath,json.Serialize(c)); Audit("更新连接器权限",""); return Status();
    }
    static void NoLinks(string path) {
        for(var d=new DirectoryInfo(path); d!=null; d=d.Parent) if(d.Exists && (d.Attributes & FileAttributes.ReparsePoint)!=0) throw new IOException("不支持符号链接或目录联接，请选择实际目录");
        if(File.Exists(path) && (File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0) throw new IOException("不允许通过链接读取文件");
    }
    string VaultPath(string relative,bool writing) {
        var c=Config(); string vault=Text(c,"vaultRoot");
        if(vault=="" || !Flag(c,writing?"vaultWrite":"vaultRead")) throw new InvalidOperationException(writing?"请先在连接器中开启知识库写入":"请先选择知识库并允许读取");
        if(String.IsNullOrWhiteSpace(relative) || Path.IsPathRooted(relative)) throw new IOException("请使用知识库内的相对路径");
        var parts=relative.Replace('\\','/').Split('/');
        foreach(string p in parts) if(p=="" || p=="." || p==".." || p.StartsWith(".") || p.EndsWith(".") || p.EndsWith(" ") || p.IndexOfAny(Path.GetInvalidFileNameChars())>=0 || Regex.IsMatch(p,"^(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(\\.|$)",RegexOptions.IgnoreCase)) throw new IOException("文件路径包含不允许的名称");
        if(!relative.EndsWith(".md",StringComparison.OrdinalIgnoreCase)) throw new IOException("仅支持 Markdown（.md）笔记");
        string full=Path.GetFullPath(Path.Combine(vault,relative));
        if(!full.StartsWith(Path.GetFullPath(vault).TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase)) throw new IOException("文件必须位于选定知识库内");
        NoLinks(full); return full;
    }
    internal object SearchNotes(string query) {
        var c=Config(); string vault=Text(c,"vaultRoot");
        if(vault=="" || !Flag(c,"vaultRead")) throw new InvalidOperationException("请先选择知识库并允许读取");
        NoLinks(vault); var found=new List<object>(); var dirs=new Queue<string>(); dirs.Enqueue(vault); int count=0,visited=0;
        while(dirs.Count>0 && count<5000 && visited++<2000 && found.Count<40) {
            string dir=dirs.Dequeue();
            foreach(string sub in Directory.GetDirectories(dir)) if(!Path.GetFileName(sub).StartsWith(".") && (File.GetAttributes(sub)&FileAttributes.ReparsePoint)==0) dirs.Enqueue(sub);
            foreach(string file in Directory.GetFiles(dir,"*.md")) {
                if(++count>5000) break;
                if((File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0 || Path.GetFileName(file).StartsWith(".")) continue;
                string relative=file.Substring(vault.TrimEnd('\\').Length+1).Replace('\\','/');
                if(query=="" || relative.IndexOf(query,StringComparison.OrdinalIgnoreCase)>=0) found.Add(new { path=relative, bytes=new FileInfo(file).Length });
                if(found.Count>=40) break;
            }
        }
        return new { notes=found, searchedFiles=count, limited=count>=5000 || visited>=2000 || found.Count>=40 };
    }
    internal object ReadNote(string path) {
        string full=VaultPath(path,false); if(new FileInfo(full).Length>200000) throw new IOException("笔记超过 200 KB，请拆分后读取");
        Audit("读取笔记",path); return new { path=path, text=File.ReadAllText(full,Encoding.UTF8) };
    }
    internal object WriteNote(string path,string content) {
        if(String.IsNullOrWhiteSpace(content)||content.Length>100000) throw new IOException("笔记内容必须为 1 至 100000 个字符");
        string full=VaultPath(path,true); Directory.CreateDirectory(Path.GetDirectoryName(full)); NoLinks(full);
        using(var stream=new FileStream(full,FileMode.CreateNew,FileAccess.Write,FileShare.None)) using(var writer=new StreamWriter(stream,new UTF8Encoding(false))) writer.Write(content);
        Audit("新建笔记",path); return new { path=path, saved=true };
    }
    static IEnumerable<Dictionary<string,object>> Rows(Dictionary<string,object> state,string key) {
        object value; if(!state.TryGetValue(key,out value)||!(value is IEnumerable)) return new Dictionary<string,object>[0];
        return ((IEnumerable)value).Cast<object>().OfType<Dictionary<string,object>>();
    }
    static Dictionary<string,object> Pick(Dictionary<string,object> row, params string[] keys) {
        var value=new Dictionary<string,object>(); foreach(string key in keys) if(row.ContainsKey(key)) value[key]=row[key]; return value;
    }
    Dictionary<string,object> State() {
        string path=Path.Combine(root,"tplan.sqlite3"); if(!File.Exists(path)) return new Dictionary<string,object>();
        using(var db=new Database(path,true)) { string raw=db.Read("tplan.v4"); return raw=="" ? new Dictionary<string,object>() : json.Deserialize<Dictionary<string,object>>(raw); }
    }
    internal object Activity(Dictionary<string,object> args) {
        var c=Config(); if(!Flag(c,"shareActivity")) throw new InvalidOperationException("请在 T计划 → 设置 → 连接器 中开启活动记录共享");
        DateTime end=DateTime.Today, start=end.AddDays(-((int)end.DayOfWeek+6)%7), parsed;
        if(Text(args,"start")!="") { if(!DateTime.TryParseExact(Text(args,"start"),"yyyy-MM-dd",null,System.Globalization.DateTimeStyles.None,out parsed)) throw new ArgumentException("start 日期无效"); start=parsed; }
        if(Text(args,"end")!="") { if(!DateTime.TryParseExact(Text(args,"end"),"yyyy-MM-dd",null,System.Globalization.DateTimeStyles.None,out parsed)) throw new ArgumentException("end 日期无效"); end=parsed; }
        if(end<start || (end-start).TotalDays>90) throw new ArgumentException("日期范围应在 1 至 91 天内");
        string from=start.ToString("yyyy-MM-dd"), to=end.ToString("yyyy-MM-dd"); var s=State();
        Func<string,bool> within = d => String.CompareOrdinal(d,from)>=0 && String.CompareOrdinal(d,to)<=0;
        var sessions=Rows(s,"sessions").Where(x=>within(Text(x,"date"))).ToArray();
        var tasks=Rows(s,"tasks").Where(x=>within(Text(x,"date")) || (x.ContainsKey("doneAt") && x["doneAt"]!=null && within(DateTimeOffset.FromUnixTimeMilliseconds(Convert.ToInt64(x["doneAt"])).LocalDateTime.ToString("yyyy-MM-dd")))).ToArray();
        var answer=new Dictionary<string,object>{{"start",from},{"end",to},{"source","T计划本地记录；计划和完成记录不代表学习效果"},{"asOf",DateTimeOffset.Now.ToString("o")},
          {"recordedMinutes",sessions.Sum(x=> { double n;return Double.TryParse(Text(x,"actual"),out n)?n:0; })},
          {"sessions",sessions.Select(x=>Pick(x,"date","title","actual","spaceId","note")).ToArray()},
          {"tasks",tasks.Select(x=>Pick(x,"id","title","date","done","doneAt","minutes","spaceId")).ToArray()},
          {"spaces",Rows(s,"spaces").Select(x=>Pick(x,"id","name","type")).ToArray()}};
        if(Flag(c,"shareConversations")) answer["conversations"]=Rows(s,"messages").Where(x=>x.ContainsKey("at")&&within(DateTimeOffset.FromUnixTimeMilliseconds(Convert.ToInt64(x["at"])).LocalDateTime.ToString("yyyy-MM-dd"))).Select(x=>Pick(x,"role","text","spaceId","at")).Take(100).ToArray();
        Audit("外部读取活动",from+" 至 "+to); return answer;
    }
    string QueueRoot { get { string p=Path.Combine(root,"handoffs"); Directory.CreateDirectory(p); return p; } }
    internal object CreateHandoff(Dictionary<string,object> args) {
        if(!Flag(Config(),"allowHandoffs")) throw new InvalidOperationException("请先在连接器中开启任务交接");
        string prompt=Text(args,"prompt"), target=Text(args,"target"); if(prompt.Length<1||prompt.Length>20000 || (target!="Codex"&&target!="WorkBuddy")) throw new ArgumentException("交接内容或目标无效");
        string id=Guid.NewGuid().ToString("N"); var item=new { id=id,target=target,prompt=prompt,status="pending",createdAt=DateTimeOffset.Now.ToString("o") };
        Atomic(Path.Combine(QueueRoot,id+".json"),json.Serialize(item)); Audit("创建交接",id);return item;
    }
    internal object Handoffs() {
        if(!Flag(Config(),"allowHandoffs")) return new object[0];
        return Directory.GetFiles(QueueRoot,"*.json").OrderByDescending(File.GetLastWriteTimeUtc).Take(40).Select(p=>json.DeserializeObject(File.ReadAllText(p))).ToArray();
    }
    internal object SubmitResult(Dictionary<string,object> args) {
        if(!Flag(Config(),"allowHandoffs")) throw new InvalidOperationException("任务交接未开启");
        string id=Text(args,"id"), result=Text(args,"text");
        if(!Regex.IsMatch(id,"^[a-f0-9]{32}$")||result.Length<1||result.Length>100000) throw new ArgumentException("交接 ID 或结果无效");
        string path=Path.Combine(QueueRoot,id+".json"); if(!File.Exists(path)) throw new IOException("交接不存在");
        var row=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(path)); if(Text(row,"status")=="completed") throw new InvalidOperationException("该交接已有结果");
        row["result"]=result;row["status"]="completed";row["completedAt"]=DateTimeOffset.Now.ToString("o"); Atomic(path,json.Serialize(row));Audit("收到交接结果",id);return new { saved=true,id=id };
    }
    internal object Call(string op,Dictionary<string,object> args) {
        switch(op) {
            case "status":return Status(); case "configure":return Configure(args);
            case "search_notes":return SearchNotes(Text(args,"query")); case "read_note":return ReadNote(Text(args,"path"));
            case "write_note":return WriteNote(Text(args,"path"),Text(args,"text"));
            case "activity":return Activity(args); case "handoff":return CreateHandoff(args); case "handoffs":return Handoffs(); case "submit_result":return SubmitResult(args);
            default:throw new ArgumentException("未知连接器操作");
        }
    }
}
