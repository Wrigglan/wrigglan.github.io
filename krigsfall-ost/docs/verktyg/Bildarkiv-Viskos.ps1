# Bildarkiv pa Viskos. Windows PowerShell 5.1.
# -Lage Uppdatera : for in nya bilder i den lokala anslagstavlan.
# -Lage Bevaka    : gor samma sak var 30:e sekund sa lange den lokala servern kors.
# -Lage Paketera  : skapar ZIP med bilder som saknas pa GitHub main.
# -Alla           : paketerar alla bilder, oavsett vad som publicerats.
param(
 [ValidateSet('Uppdatera','Bevaka','Paketera')][string]$Lage='Uppdatera',
 [switch]$Alla,
 [string]$Aar='C:\Users\visko\Documents\DCS-KrigsfallOst-AAR',
 [string]$TavlaBas='D:\Arkiv\KrigsfallOst-Tavla',
 [string]$Ut='',
 [int]$ServerPid=0
)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
if(-not ('KfoBildarkiv' -as [type])) {
 Add-Type -ReferencedAssemblies @('System.Core','System.Drawing','System.Web.Extensions','System.IO.Compression','System.IO.Compression.FileSystem') -TypeDefinition @'
using System;
using System.IO;
using System.IO.Compression;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Drawing2D;

public static class KfoBildarkiv {
    class Photo {
        public string Id, Camera;
        public string Main, Front, Back;
        public Dictionary<string,object> Meta, Card;
    }

    static JavaScriptSerializer Json() {
        var j = new JavaScriptSerializer();
        j.MaxJsonLength = Int32.MaxValue;
        j.RecursionLimit = 200;
        return j;
    }
    static Dictionary<string,object> D(object o) { return o as Dictionary<string,object> ?? new Dictionary<string,object>(); }
    static object G(Dictionary<string,object> d, string k) {
        object v;
        return d != null && d.TryGetValue(k, out v) ? v : null;
    }
    static string S(Dictionary<string,object> d, string k) {
        object v = G(d,k);
        return v == null ? "" : Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture);
    }
    static IEnumerable<object> L(Dictionary<string,object> d, string k) {
        object v=G(d,k);
        if(v == null || v is string || v is IDictionary) return new object[0];
        var e=v as IEnumerable;
        return e == null ? new object[0] : e.Cast<object>();
    }
    static byte[] Bytes(string p) {
        using(var f=new FileStream(p,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
        using(var m=new MemoryStream()) { f.CopyTo(m); return m.ToArray(); }
    }
    static Dictionary<string,object> Read(string p) {
        if(!File.Exists(p)) return new Dictionary<string,object>();
        string t=Encoding.UTF8.GetString(Bytes(p)).TrimStart('\uFEFF');
        return D(Json().DeserializeObject(t));
    }
    static void Write(string p, object o) {
        Directory.CreateDirectory(Path.GetDirectoryName(p));
        string tmp=p+".bilder.tmp";
        File.WriteAllText(tmp,Json().Serialize(o),new UTF8Encoding(false));
        if(File.Exists(p)) File.Replace(tmp,p,null);
        else File.Move(tmp,p);
    }
    static string Hex(byte[] b) { return BitConverter.ToString(b).Replace("-","").ToLowerInvariant(); }
    static byte[] Sha(byte[] b) { using(var h=SHA256.Create()) return h.ComputeHash(b); }
    static string Digest(Photo p) {
        using(var m=new MemoryStream()) {
            foreach(string f in new [] {p.Main,p.Front,p.Back}) {
                byte[] b=f==null ? new byte[]{(byte)'-'} : Sha(Bytes(f));
                m.Write(b,0,b.Length);
            }
            return Hex(Sha(m.ToArray())).Substring(0,20);
        }
    }
    static string Slug(string s) {
        return Regex.Replace((s??"").ToLowerInvariant().Replace("\u00f6","o"),"[^a-z0-9]+","-").Trim('-');
    }
    static string Code(string s) {
        var m=Regex.Match((s??"").ToUpperInvariant().Replace("\u00d6","O"),@"(?:^|[^A-Z])(MO|OP)[-_ ]?0*(\d{1,3})([A-Z]?)(?=$|[^A-Z0-9])");
        if(!m.Success) return "";
        string n=Int32.Parse(m.Groups[2].Value).ToString();
        return m.Groups[1].Value=="MO" ? "M\u00d6-"+n.PadLeft(2,'0') : "OP-"+n.PadLeft(3,'0')+m.Groups[3].Value;
    }
    static bool IsImage(string p) {
        string e=Path.GetExtension(p).ToLowerInvariant();
        return e==".jpg"||e==".jpeg"||e==".png"||e==".webp";
    }
    static string Inside(string session,string dir,string rel) {
        if(String.IsNullOrEmpty(rel)) return null;
        try {
            string p=Path.GetFullPath(Path.Combine(dir,rel.Replace('/',Path.DirectorySeparatorChar)));
            string root=Path.GetFullPath(session).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar;
            return p.StartsWith(root,StringComparison.OrdinalIgnoreCase)&&File.Exists(p)?p:null;
        } catch { return null; }
    }
    static object Num(Dictionary<string,object> a,string ak,Dictionary<string,object> b,string bk) {
        object v=G(a,ak)??G(b,bk);
        if(v==null) return null;
        double d;
        if(Double.TryParse(Convert.ToString(v,System.Globalization.CultureInfo.InvariantCulture),System.Globalization.NumberStyles.Any,System.Globalization.CultureInfo.InvariantCulture,out d))
            return (int)Math.Round(d);
        return null;
    }
    static string First(params string[] a) {
        foreach(string s in a) if(!String.IsNullOrEmpty(s)) return s;
        return "";
    }
    static List<Photo> Collect(string sess) {
        var list=new List<Photo>();
        string photos=Path.Combine(sess,"photos");
        string hk=Path.Combine(photos,"handkamera");
        string cards=Path.Combine(hk,"spaningskort");
        if(Directory.Exists(hk)) {
            foreach(string p in Directory.GetFiles(hk).OrderBy(x=>x,StringComparer.Ordinal)) {
                if(!IsImage(p)) continue;
                string stem=Path.GetFileNameWithoutExtension(p);
                if(stem.EndsWith("_original")) continue;
                string cp=Path.Combine(cards,stem+"_bildprotokoll.json");
                var c=Read(cp);
                var meta=Read(Path.ChangeExtension(p,".json"));
                list.Add(new Photo {
                    Id=Slug(stem),Main=p,Meta=meta,Card=c,Camera="Handkamera 101B",
                    Front=Inside(sess,cards,S(c,"framsida"))??Inside(sess,cards,stem+"_framsida.jpg"),
                    Back=Inside(sess,cards,S(c,"baksida"))??Inside(sess,cards,stem+"_baksida.png")
                });
            }
        } else if(Directory.Exists(photos)) {
            foreach(string p in Directory.GetFiles(photos).OrderBy(x=>x,StringComparer.Ordinal)) {
                if(!IsImage(p)) continue;
                list.Add(new Photo {Id=Slug(Path.GetFileNameWithoutExtension(p)),Main=p,
                    Meta=Read(Path.ChangeExtension(p,".json")),Card=new Dictionary<string,object>(),Camera="Tidigare spaningskamera"});
            }
        }
        return list;
    }
    static void Save(string src,string dest,int size,long quality) {
        Directory.CreateDirectory(Path.GetDirectoryName(dest));
        using(var ms=new MemoryStream(Bytes(src)))
        using(var im=Image.FromStream(ms)) {
            double scale=Math.Min(1.0,(double)size/Math.Max(im.Width,im.Height));
            int w=Math.Max(1,(int)Math.Round(im.Width*scale));
            int h=Math.Max(1,(int)Math.Round(im.Height*scale));
            using(var bm=new Bitmap(w,h)) {
                using(var g=Graphics.FromImage(bm)) {
                    g.Clear(Color.White);
                    g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode=PixelOffsetMode.HighQuality;
                    g.DrawImage(im,new Rectangle(0,0,w,h));
                }
                var codec=ImageCodecInfo.GetImageEncoders().First(c=>c.FormatID==ImageFormat.Jpeg.Guid);
                using(var ep=new EncoderParameters(1)) {
                    ep.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,quality);
                    bm.Save(dest,codec,ep);
                }
            }
        }
    }
    static Dictionary<string,object> Summary(string sess) {
        var d=new Dictionary<string,object>();
        foreach(string n in new [] {"test_summary.json","summary.json","aar_summary.json"})
            foreach(var kv in Read(Path.Combine(sess,n))) d[kv.Key]=kv.Value;
        return d;
    }
    static IEnumerable<string> Sessions(string aar) {
        var result=new List<string>();
        foreach(string sub in new [] {"archive","test"}) {
            string d=Path.Combine(aar,sub);
            if(Directory.Exists(d))
                result.AddRange(Directory.GetDirectories(d).OrderBy(x=>x,StringComparer.Ordinal).Where(x=>Directory.Exists(Path.Combine(x,"photos"))));
        }
        return result;
    }

    // Cache avoids rereading every original image on each scan.
    static Dictionary<string,string> cache=new Dictionary<string,string>();
    static string CachedDigest(Photo p) {
        string key=String.Join("|",new [] {p.Main,p.Front,p.Back}.Select(f=> {
            if(f==null) return "-";
            var i=new FileInfo(f);
            return f+":"+i.Length+":"+i.LastWriteTimeUtc.Ticks;
        }));
        string v;
        if(!cache.TryGetValue(key,out v)) { v=Digest(p); cache[key]=v; }
        return v;
    }

    public static string Run(string aar,string board,string lockPath,string packDir,string publishedJson) {
        bool pack=!String.IsNullOrEmpty(packDir);
        FileStream gate=null;
        try {
            if(!pack && !String.IsNullOrEmpty(lockPath)) {
                try { gate=new FileStream(lockPath,FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None); }
                catch(IOException) { return "Synkning pagar; forsoker igen senare."; }
            }
            string indexPath=Path.Combine(board,"data","bildarkiv.json");
            Dictionary<string,object> index;
            if(pack && !String.IsNullOrEmpty(publishedJson) && File.Exists(publishedJson)) index=Read(publishedJson);
            else if(pack && publishedJson=="ALL") index=new Dictionary<string,object>();
            else index=Read(indexPath);
            if(!pack && !File.Exists(indexPath)) return "Bildarkivet finns inte pa tavlan annu.";
            var flights=L(index,"flygningar").Select(x=>D(x)).ToList();
            var boardData=Read(Path.Combine(board,"data","anslagstavla.json"));
            var diary=L(D(G(boardData,"flygdagbok")),"poster").Select(x=>D(x)).ToList();
            var packFiles=new Dictionary<string,string>();
            int changed=0;
            var errors=new List<string>();

            foreach(string sess in Sessions(aar)) {
                try {
                    var sum=Summary(sess);
                    if(S(sum,"scope")=="non_campaign_test" || S(Read(Path.Combine(sess,"test_summary.json")),"scope")=="non_campaign_test") continue;
                    string name=S(sum,"mission_name");
                    string code=First(Code(name),Code(Path.GetFileName(sess)));
                    if(code=="") continue;
                    var photos=Collect(sess);
                    if(photos.Count==0) continue;
                    string session=First(S(sum,"session_id"),photos.Select(p=>S(p.Meta,"session_id")).FirstOrDefault(x=>x!=""),Path.GetFileName(sess));
                    string fid="bilder-"+Slug(session);
                    var matches=diary.Where(p=>Code(S(p,"op"))==code).ToList();
                    string date=First(photos.Select(p=>S(p.Card,"kampanjdatum")).FirstOrDefault(x=>x!=""),
                        matches.Where(p=>S(p,"session_id")==session).Select(p=>S(p,"datum")).FirstOrDefault(),
                        pack ? "" : S(D(G(boardData,"l\u00e4ge")),"kampanjdatum"));
                    if(date=="" && matches.Count>0) date=S(matches[matches.Count-1],"datum");
                    if(date!="" && String.CompareOrdinal(date,"1987-01-01")<0) continue;
                    var flight=flights.FirstOrDefault(f=>S(f,"id")==fid);
                    var oldPhotos=flight==null ? new List<Dictionary<string,object>>() : L(flight,"bilder").Select(x=>D(x)).ToList();
                    bool any=false;
                    int n=0;
                    foreach(var p in photos) {
                        n++;
                        string h=CachedDigest(p);
                        var old=oldPhotos.FirstOrDefault(b=>S(b,"id")==p.Id);
                        var keys=new List<string>{"bild","miniatyr"};
                        if(p.Front!=null) keys.Add("fram");
                        if(p.Back!=null) keys.Add("bak");
                        bool complete=old!=null && keys.All(k=>S(old,k)!="" && (pack || File.Exists(Path.Combine(board,S(old,k).Replace('/',Path.DirectorySeparatorChar)))));
                        if(complete && S(old,"kalla")==h) continue;
                        any=true;
                        if(pack) continue;

                        if(flight==null) {
                            if(date=="") throw new Exception("Kampanjdatum saknas.");
                            string title=Regex.Replace(name,@"^\s*(?:M[\u00d6O]|OP)[-_ ]?\d+[A-Za-z]?\s*[-:\u2013\u2014]\s*","",RegexOptions.IgnoreCase).Trim();
                            flight=new Dictionary<string,object> {
                                {"id",fid},{"session",session},{"op",code},{"datum",date},
                                {"titel",title==""?code:title},{"typ",code.StartsWith("M")?"ovning":"skarp"},
                                {"ordning",First(S(sum,"started_utc"),S(p.Meta,"captured_utc"),session)}
                            };
                            flights.Add(flight);
                        }
                        var entry=old ?? new Dictionary<string,object>();
                        string folder="assets/anslagstavla/bildarkiv/"+Slug(code)+"/"+Slug(session);
                        string prefix=folder+"/"+p.Id+"-"+h.Substring(0,8)+"-lokal-";
                        var sources=new Dictionary<string,string>{{"bild",p.Main},{"miniatyr",p.Front??p.Main}};
                        if(p.Front!=null) sources["fram"]=p.Front;
                        if(p.Back!=null) sources["bak"]=p.Back;
                        foreach(var kv in sources) {
                            string rel=prefix+kv.Key+".jpg";
                            int size=kv.Key=="miniatyr"?480:(kv.Key=="bild"?1600:1800);
                            string dest=Path.Combine(board,rel.Replace('/',Path.DirectorySeparatorChar));
                            if(!File.Exists(dest)) Save(kv.Value,dest,size,kv.Key=="miniatyr"?75:84);
                            entry[kv.Key]=rel;
                        }
                        entry["id"]=p.Id;
                        entry["nr"]=Num(p.Card,"bildruta",p.Meta,"frame_number")??n;
                        entry["kamera"]=p.Camera;
                        entry["tid"]=First(S(p.Card,"tid"),S(p.Meta,"mission_time_hms"));
                        entry["hojd_m"]=Num(p.Card,"hojd_m",p.Meta,"alt_msl_m");
                        entry["fart_kmh"]=Num(p.Card,"fart_kmh",p.Meta,"tas_kmh");
                        entry["kalla"]=h;
                        string manual=S(p.Card,"stalhammars_bedomning");
                        if(manual!="" && !Regex.IsMatch(manual,@"krigsm[a\u00e4]t|grundber[a\u00e4]ttelse|slutvillkor",RegexOptions.IgnoreCase)) {
                            entry["bedomning"]=Regex.Replace(manual,@"(\d+(?:[.,]\d+)?)\s?km(?![/\w])",m=> {
                                double v=Double.Parse(m.Groups[1].Value.Replace(",","."),System.Globalization.CultureInfo.InvariantCulture)/10.0;
                                return v.ToString("0.##",System.Globalization.CultureInfo.InvariantCulture).Replace(".",",")+" mil";
                            });
                        }
                        if(old==null) oldPhotos.Add(entry);
                        changed++;
                    }
                    if(!pack && flight!=null && any) {
                        flight["bilder"]=oldPhotos.OrderBy(b=>Convert.ToInt32(G(b,"nr")??0)).ThenBy(b=>S(b,"id"),StringComparer.Ordinal).ToList();
                    }
                    if(pack && any) {
                        string relRoot=Path.GetFileName(Path.GetDirectoryName(sess))+"/"+Path.GetFileName(sess);
                        foreach(string sn in new [] {"test_summary.json","summary.json","aar_summary.json"}) {
                            string f=Path.Combine(sess,sn);
                            if(File.Exists(f)) packFiles[relRoot+"/"+sn]=f;
                        }
                        foreach(var p in photos) {
                            foreach(string f in new [] {p.Main,p.Front,p.Back,Path.ChangeExtension(p.Main,".json")}) {
                                if(f!=null && File.Exists(f)) packFiles[relRoot+"/"+f.Substring(sess.Length+1).Replace(Path.DirectorySeparatorChar,'/')] = f;
                            }
                            string cp=Path.Combine(sess,"photos","handkamera","spaningskort",Path.GetFileNameWithoutExtension(p.Main)+"_bildprotokoll.json");
                            if(File.Exists(cp)) packFiles[relRoot+"/"+cp.Substring(sess.Length+1).Replace(Path.DirectorySeparatorChar,'/')]=cp;
                        }
                        changed++;
                    }
                } catch(Exception e) { errors.Add(Path.GetFileName(sess)+": "+e.Message); }
            }

            string output="";
            if(pack) {
                if(packFiles.Count>0) {
                    Directory.CreateDirectory(packDir);
                    string zip=Path.Combine(packDir,"bildarkiv-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+".zip");
                    using(var fs=new FileStream(zip,FileMode.Create,FileAccess.ReadWrite))
                    using(var z=new ZipArchive(fs,ZipArchiveMode.Create)) {
                        foreach(var kv in packFiles) {
                            var e=z.CreateEntry(kv.Key,CompressionLevel.Fastest);
                            using(var o=e.Open()) { byte[] b=Bytes(kv.Value); o.Write(b,0,b.Length); }
                        }
                    }
                    const long limit=80L*1024*1024;
                    if(new FileInfo(zip).Length>limit) {
                        var parts=new List<string>();
                        using(var input=File.OpenRead(zip)) {
                            byte[] buf=new byte[1024*1024];
                            int i=0;
                            while(input.Position<input.Length) {
                                i++;
                                string part=zip+".part"+i.ToString("000");
                                using(var o=File.Create(part)) {
                                    long left=limit;
                                    while(left>0) {
                                        int r=input.Read(buf,0,(int)Math.Min(buf.Length,left));
                                        if(r==0) break;
                                        o.Write(buf,0,r); left-=r;
                                    }
                                }
                                parts.Add(part);
                            }
                        }
                        File.Delete(zip);
                        output=String.Join(Environment.NewLine,parts);
                    } else output=zip;
                } else output="Inga nya bilder.";
            } else if(changed>0) {
                flights=flights.OrderBy(f=>S(f,"datum"),StringComparer.Ordinal).ThenBy(f=>S(f,"ordning"),StringComparer.Ordinal).ThenBy(f=>S(f,"id"),StringComparer.Ordinal).ToList();
                index["version"]=1;
                index["flygningar"]=flights;
                Write(indexPath,index);
                output="Bildarkiv: "+changed+" nya eller uppdaterade bilder.";
            }
            if(errors.Count>0) output+=(output==""?"":Environment.NewLine)+String.Join(Environment.NewLine,errors);
            return output;
        } finally { if(gate!=null) gate.Dispose(); }
    }
}

'@
}
$board=Join-Path $TavlaBas 'repo\krigsfall-ost'
$lock=Join-Path $TavlaBas 'synk.lock'
$log=Join-Path $TavlaBas 'bildarkiv.log'
if($Lage -eq 'Paketera') {
 if(-not $Ut){$Ut=Join-Path $env:TEMP 'KrigsfallOst-Bildarkiv'}
 $tmp=Join-Path $env:TEMP ('kfo-publicerat-'+[Guid]::NewGuid().ToString('N')+'.json')
 try {
  if($Alla){$published='ALL'}
  else {
   [Net.ServicePointManager]::SecurityProtocol=[Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
   $c=New-Object Net.WebClient
   try {$c.DownloadFile(('https://raw.githubusercontent.com/Wrigglan/wrigglan.github.io/main/krigsfall-ost/data/bildarkiv.json?t='+[DateTime]::UtcNow.Ticks),$tmp)}
   finally {$c.Dispose()}
   $published=$tmp
  }
  [KfoBildarkiv]::Run($Aar,$board,$lock,$Ut,$published)
 } finally {if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp -Force}}
} elseif($Lage -eq 'Bevaka') {
 $mutex=New-Object Threading.Mutex($false,'Local\KrigsfallOstBildarkiv')
 $held=$false
 try {$held=$mutex.WaitOne(0)} catch [Threading.AbandonedMutexException] {$held=$true}
 if(-not $held){exit 0}
 try {
  $last=''
  while($true) {
   if($ServerPid -gt 0 -and -not (Get-Process -Id $ServerPid -ErrorAction SilentlyContinue)){break}
   try {$r=[KfoBildarkiv]::Run($Aar,$board,$lock,'','')}
   catch {$r=$_.Exception.Message}
   if($r -and $r -ne $last) {
    if((Test-Path -LiteralPath $log) -and (Get-Item -LiteralPath $log).Length -gt 1000000){Remove-Item -LiteralPath $log -Force}
    Add-Content -LiteralPath $log -Value ((Get-Date -Format s)+' '+$r) -Encoding UTF8
   }
   $last=$r
   Start-Sleep -Seconds 30
  }
 } finally {$mutex.ReleaseMutex();$mutex.Dispose()}
} else {
 [KfoBildarkiv]::Run($Aar,$board,$lock,'','')
}
