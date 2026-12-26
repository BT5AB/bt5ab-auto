package com.bt5ab.auto2027;
import java.io.*;
import java.net.*;
import org.json.*;

final class Api {
    static final String ROOT="https://bt5ab-auto.onrender.com/api/";
    static final Api member=new Api(),admin=new Api();
    private volatile String cookie="";
    static java.util.List<Five> feed(boolean one)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(one?Five.ONE_URL:Five.URL).openConnection();
        try{
            c.setUseCaches(false);c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(8000);c.setReadTimeout(10000);
            int status=c.getResponseCode();
            if(status!=200)throw new IOException("تعذر تحديث الإشارات • "+status);
            return Five.read(read(c.getInputStream()),one);
        }finally{c.disconnect();}
    }
    static String read(InputStream in) throws Exception {
        try(BufferedReader r=new BufferedReader(new InputStreamReader(in,"UTF-8"))){
            StringBuilder s=new StringBuilder(); String line;
            while((line=r.readLine())!=null){s.append(line);if(s.length()>4000000)throw new IOException();}
            return s.toString();
        }
    }
    Object call(String path,JSONObject body) throws Exception {
        HttpURLConnection c=(HttpURLConnection)new URL(ROOT+path).openConnection();
        try{
            c.setInstanceFollowRedirects(false); c.setUseCaches(false);
            c.setConnectTimeout(12000); c.setReadTimeout(35000);
            if(path.startsWith("members/")&&!cookie.isEmpty()) c.setRequestProperty("Cookie",cookie);
            if(body!=null){
                c.setRequestMethod("POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type","application/json");
                try(OutputStream out=c.getOutputStream()){out.write(body.toString().getBytes("UTF-8"));}
            }
            int code=c.getResponseCode();
            if(code!=200){
                String msg="تعذر الطلب • "+code;
                try{msg=new JSONObject(read(c.getErrorStream())).optString("error",msg);}catch(Exception ignored){}
                throw new IOException(msg);
            }
            String header=c.getHeaderField("Set-Cookie");
            if(path.startsWith("members/") && header!=null && header.startsWith(this==admin?"bt5ab_admin=":"bt5ab_member=")) cookie=header.split(";")[0];
            return new JSONTokener(read(c.getInputStream())).nextValue();
        }finally{c.disconnect();}
    }
    JSONObject get(String path)throws Exception{return (JSONObject)call(path,null);}
    void clear(){cookie="";}
}
