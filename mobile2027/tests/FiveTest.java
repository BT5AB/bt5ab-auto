package com.bt5ab.auto2027;
import java.time.*;
import java.util.*;
import java.nio.file.*;
class FiveTest {
    public static void main(String[] args)throws Exception{
        Instant pub=Instant.parse("2026-12-26T20:58:00Z");
        String signal="AUDJPY-OTC 🔥 00:00 [🇹🇷] ⏳ 5 Minutes ⏩ Put DOWN";
        Five f=Five.parse("1",signal,pub);
        if(f==null||f.up||!f.entry.equals(pub.plusSeconds(120))||!f.end().equals(pub.plusSeconds(420)))throw new AssertionError();
        if(!f.upcoming(pub)||f.upcoming(f.entry)||f.upcoming(pub.minusSeconds(1)))throw new AssertionError();
        for(String bad:new String[]{"❌","💵",signal.replace("5 Minutes","1 Minute"),signal.replace("🇹🇷",""),signal.replace("00:00","23:50"),signal.replace("Put DOWN","Call DOWN")})
            if(Five.parse("1",bad,pub)!=null)throw new AssertionError();
        System.out.println("PASS 5m timing, midnight, expiry, malformed, results and 1m rejection");
        if(args.length>0){
            List<Five> rows=Five.read(Files.readString(Path.of(args[0])));
            System.out.println("Parsed public Q5M signals: "+rows.size());
            for(Five x:rows)System.out.println(x.post+" "+x.pair+" "+x.entry+" "+x.end()+" "+(x.up?"CALL":"PUT"));
            if(rows.size()!=10||!Five.read(Files.readString(Path.of(args[1]))).isEmpty())throw new AssertionError();
            System.out.println("PASS Q1M excluded");
        }
    }
}
