package com.bt5ab.signals;
import android.app.Activity;
import android.webkit.*;
public class Main extends Activity {
 WebView view;
 public void onCreate(android.os.Bundle b){
 super.onCreate(b);
 view=new WebView(this);
 view.setBackgroundColor(0xff090f21);
 view.getSettings().setJavaScriptEnabled(true);
 view.getSettings().setAllowContentAccess(false);
 view.setWebViewClient(new WebViewClient(){
 public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
 if(r.hasGesture()&&r.getUrl().toString().equals("https://bt5ab-signal-worker.onrender.com/member.html")){
 try{startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,r.getUrl()));}catch(Exception ignored){}
 }
 return true;
 }
 });
 setContentView(view);
 view.loadUrl("file:///android_asset/index.html");
 }
 protected void onDestroy(){view.destroy();super.onDestroy();}
}
