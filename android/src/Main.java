package com.bt5ab.team;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.widget.*;
import android.view.*;
import android.webkit.*;
import android.net.Uri;
import android.content.Intent;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.json.*;

public class Main extends Activity {
    private static final String APPS="https://appassets.androidplatform.net/";
    private static final String TEAM="https://bt5ab-team-link.onrender.com";
    private static final String DERIV="https://api.derivws.com/trading/v1/options/accounts";
    private final ExecutorService pool=Executors.newFixedThreadPool(3);
    private WebView local,remote;
    private LinearLayout root,header;
    private boolean active;
    private int dp(int n){return (int)(n*getResources().getDisplayMetrics().density);}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(12,17,22));
        if(android.os.Build.VERSION.SDK_INT>=35)root.setOnApplyWindowInsetsListener((v,i)->{
            android.graphics.Insets a=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            v.setPadding(a.left,a.top,a.right,a.bottom);return i;
        });
        setContentView(root);
        local=web();root.addView(local,new LinearLayout.LayoutParams(-1,0,1));
        local.setWebViewClient(new WebViewClient(){
          @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
          @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
             String u=r.getUrl().toString();
             if(u.startsWith(APPS)){
                String n=u.substring(APPS.length());
                if(n.matches("[a-zA-Z0-9_-]+[.](html|css|js|webp)"))try{
                    String mime=n.endsWith(".js")?"text/javascript":n.endsWith(".webp")?"image/webp":n.endsWith(".css")?"text/css":"text/html";
                    return new WebResourceResponse(mime,n.endsWith(".webp")?null:"UTF-8",getAssets().open(n));
                }catch(IOException e){ }
             }
             return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
          }
        });
        local.addJavascriptInterface(new Local(),"BT5AB");
        local.loadUrl(APPS+"index.html");
    }
    private WebView web(){
        WebView w=new WebView(this);WebSettings s=w.getSettings();
        s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setGeolocationEnabled(false);s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setSupportMultipleWindows(false);w.setWebChromeClient(new WebChromeClient());
        w.setBackgroundColor(Color.rgb(12,17,22));return w;
    }
    // A remote broker or member page never shares the local JavaScript bridge.
    private void page(String url){
        if(remote!=null||active)return;
        if(url.equals("developers")){
          try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://developers.deriv.com/")));}catch(Exception ignored){}
          return;
        }
        String address;
        switch(url){
          case "quotex":address="https://quotex.com/ar/sign-in/";break;
          case "pocket":address="https://pocketoption.com/ar/login/";break;
          case "members":address="https://bt5ab-auto.onrender.com/";break;
          case "admin":address="https://bt5ab-auto.onrender.com/?admin=1";break;
          default:return;
        }
        final String host=Uri.parse(address).getHost();
        header=new LinearLayout(this);
        Button back=new Button(this);back.setText("BT5AB  ×");back.setOnClickListener(v->closePage());
        TextView title=new TextView(this);title.setTextColor(0xffffdc97);title.setText(host);title.setGravity(Gravity.CENTER);
        header.addView(back);header.addView(title,new LinearLayout.LayoutParams(0,-1,1));
        if(url.equals("quotex")){
            Button check=new Button(this);check.setText("فحص الشاشة");check.setTextSize(13);
            check.setOnClickListener(v->screenCheck());header.addView(check);
        }
        remote=web();
        remote.setWebViewClient(new WebViewClient(){
          @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
             Uri u=r.getUrl();String h=u.getHost();
             if("https".equals(u.getScheme())&&h!=null&&(h.equals(host)||h.endsWith("."+host)))return false;
             if("https".equals(u.getScheme())&&r.isForMainFrame()&&r.hasGesture())
                 try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}
             return true;
          }
          @Override public void onPageStarted(WebView w,String url,android.graphics.Bitmap icon){
             title.setText(Uri.parse(url).getHost());
          }
        });
        root.addView(header,-1,dp(52));root.addView(remote,new LinearLayout.LayoutParams(-1,0,1));
        local.setVisibility(View.GONE);remote.loadUrl(address);
    }
    private String countLabel(int n){
        return n==1?"ظاهر مرة واحدة":n>1?"أكثر من زر":"غير واضح";
    }
    private String present(JSONObject flags,String key){
        return flags.optBoolean(key)?"ظاهر":"غير واضح";
    }
    private void screenCheck(){
        final WebView w=remote;
        final String address=w==null?null:w.getUrl();
        if(address==null||!address.startsWith("https://quotex.com/")){
            Toast.makeText(this,"افتحي شاشة التداول من موقع كيوتكس أولاً",Toast.LENGTH_LONG).show();return;
        }
        StringBuilder js=new StringBuilder();
        try(BufferedReader r=new BufferedReader(new InputStreamReader(getAssets().open("screen-check.js"),StandardCharsets.UTF_8))){
            String line;while((line=r.readLine())!=null)js.append(line).append('\n');
        }catch(Exception e){Toast.makeText(this,"تعذر فتح الفحص",Toast.LENGTH_LONG).show();return;}
        w.evaluateJavascript(js.toString(),raw->{
            if(isFinishing()||isDestroyed()||remote!=w||!address.equals(w.getUrl()))return;
            String report;
            try{
                if(raw==null||raw.length()>400)throw new JSONException("Unavailable");
                JSONObject f=new JSONObject(raw);
                boolean demo=f.getBoolean("demo"),real=f.getBoolean("real");
                String type=demo==real?"غير واضح":demo?"تجريبي":"حقيقي";
                report="تسمية الحساب · "+type+"\n"+
                       "زوج OTC · "+present(f,"otc")+"\n"+
                       "زر الصعود · "+countLabel(f.getInt("up"))+"\n"+
                       "زر الهبوط · "+countLabel(f.getInt("down"))+"\n"+
                       "عنوان المبلغ · "+present(f,"amountLabel")+"\n"+
                       "عنوان الوقت · "+present(f,"timeLabel")+"\n"+
                       "نص دقيقة واحدة · "+present(f,"minuteLabel")+"\n"+
                       (f.optBoolean("overlap")?"تداخلت تسميات الاتجاهين.\n":"")+
                       "الفحص يقرأ التسميات فقط. لم يتحقق من القيم أو يرسل صفقة.";
            }catch(Exception e){
                report="تعذّر فحص هذه الصفحة. افتحي شاشة التداول في كيوتكس وأغلقي نوافذ الدخول والقوائم ثم أعيدي الفحص. لم يُرسل أي أمر.";
            }
            final String safe=report;
            new android.app.AlertDialog.Builder(this).setTitle("فحص شاشة كيوتكس").setMessage(safe)
              .setPositiveButton("إغلاق",null)
              .setNeutralButton("نسخ الملخّص",(d,i)->{
                android.content.ClipboardManager manager=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
                manager.setPrimaryClip(android.content.ClipData.newPlainText("BT5AB",safe));
                Toast.makeText(this,"نُسخ الملخّص",Toast.LENGTH_SHORT).show();
              }).show();
        });
    }
    private void closePage(){
        if(remote==null)return;
        root.removeView(header);root.removeView(remote);remote.destroy();remote=null;
        local.setVisibility(View.VISIBLE);
    }
    @Override public void onBackPressed(){
        if(remote!=null){if(remote.canGoBack())remote.goBack();else closePage();return;}
        if(active){pauseSession();return;} super.onBackPressed();
    }
    private void pauseSession(){if(local!=null)local.evaluateJavascript("window.pauseBT && window.pauseBT()",null);}
    @Override protected void onPause(){pauseSession();super.onPause();}
    @Override protected void onDestroy(){pool.shutdownNow();closePage();root.removeView(local);local.destroy();local=null;super.onDestroy();}
    @Override protected void onActivityResult(int request,int result,Intent intent){
        super.onActivityResult(request,result,intent);
        if(request!=84||result!=RESULT_OK||intent==null||intent.getData()==null||local==null)return;
        Uri file=intent.getData();
        if(!"content".equals(file.getScheme()))return;
        pool.execute(()->{
            String value="";
            try(InputStream in=getContentResolver().openInputStream(file);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                int b;
                while(out.size()<80 && (b=in.read())!=-1)out.write(b);
                String candidate=out.toString("UTF-8").trim();
                if(candidate.matches("[a-zA-Z0-9_-]{32}"))value=candidate;
            }catch(Exception ignored){}
            final String k=JSONObject.quote(value);
            runOnUiThread(()->{if(local!=null)local.evaluateJavascript("window.importOwner("+k+")",null);});
        });
    }
    private class Local {
      @JavascriptInterface public void ownerFile(){
        runOnUiThread(()->{
          if(active||remote!=null)return;
          Intent picker=new Intent(Intent.ACTION_OPEN_DOCUMENT);
          picker.addCategory(Intent.CATEGORY_OPENABLE);picker.setType("text/plain");
          try{startActivityForResult(picker,84);}catch(Exception ignored){}
        });
      }
      @JavascriptInterface public void view(String id){runOnUiThread(()->page(id));}
      @JavascriptInterface public void running(boolean yes){runOnUiThread(()->{active=yes;root.setKeepScreenOn(yes);});}
      @JavascriptInterface public void call(int id,String op,String args){
        pool.execute(()->{
           String result;
           try{result=exchange(op,new JSONObject(args));}catch(Exception e){result="{\"failure\":true}";}
           final String text=JSONObject.quote(result);
           runOnUiThread(()->{if(local!=null)local.evaluateJavascript("window.returnBT("+id+","+text+")",null);});
        });
      }
    }
    private String exchange(String op,JSONObject data)throws Exception{
        boolean broker=op.equals("accounts")||op.equals("otp");
        String endpoint,body=null,token;
        if(broker){
          endpoint=DERIV;token=data.getString("token");
          if(op.equals("otp")){
            String id=data.getString("id");
            if(!id.matches("[a-zA-Z0-9_-]{2,64}"))throw new IOException();
            endpoint+="/"+id+"/otp";body="{}";
          }
        }else{
          if(!op.matches("/(allow|members|stop|join|next|publish)"))throw new IOException();
          endpoint=TEAM+op;token=data.getString("key");body=data.getJSONObject("body").toString();
        }
        HttpsURLConnection c=(HttpsURLConnection)new URL(endpoint).openConnection();
        try{
          c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(14000);
          c.setUseCaches(false);c.setRequestProperty("Accept","application/json");
          c.setRequestProperty("Authorization","Bearer "+token);
          if(broker)c.setRequestProperty("Deriv-App-ID",data.getString("app"));
          if(body!=null){
             c.setDoOutput(true);c.setRequestMethod("POST");c.setRequestProperty("Content-Type","application/json");
             try(OutputStream os=c.getOutputStream()){os.write(body.getBytes(StandardCharsets.UTF_8));}
          }
          int status=c.getResponseCode();
          if(status!=200&&status!=201)return "{\"http\":"+status+"}";
          try(InputStream in=c.getInputStream();ByteArrayOutputStream all=new ByteArrayOutputStream()){
             byte[] buffer=new byte[4096];int n;
             while((n=in.read(buffer))!=-1){if(all.size()+n>131072)throw new IOException();all.write(buffer,0,n);}
             return new JSONObject(all.toString("UTF-8")).toString();
          }
        }finally{c.disconnect();}
    }
}
