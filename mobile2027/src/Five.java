package com.bt5ab.auto2027;

import java.time.*;
import java.util.*;
import java.util.regex.*;

final class Five {
    static final String URL="https://t.me/s/TeleBinary_Q5M";
    static final Pattern POST=Pattern.compile("^TeleBinary_Q5M/([0-9]+)\"");
    static final Pattern DATE=Pattern.compile("datetime=\"([^\"]+)\"");
    static final Pattern BODY=Pattern.compile("message_text js-message_text\"[^>]*>(.*?)</div>",Pattern.DOTALL);
    static final Pattern SIGNAL=Pattern.compile("^(?:🟥|🟩)? *([A-Z]{6})-OTC *🔥 *(\\d{2}:\\d{2}) *\\[ *🇹🇷 *\\] *⏳ *5 Minutes *⏩ *(Call UP|Put DOWN)\\b");
    static final String ONE_URL="https://t.me/s/ggjjuygff";
    static final Pattern ONE_POST=Pattern.compile("^ggjjuygff/([0-9]+)\"");
    static final Pattern ONE_SIGNAL=Pattern.compile("Ativo *: *([A-Z]{3})/([A-Z]{3}) *\\(OTC\\).{0,40}?Direction *: *(CALL|PUT)\\b.{0,40}?Time *: *(\\d{2}:\\d{2}) *\\(-3\\).{0,100}?Timeframe *: *M1\\b");
    static Five minute(String id,String raw,Instant published){
        Matcher m=ONE_SIGNAL.matcher(raw.replace("&nbsp;"," ").replaceAll("[\\s\\p{Z}]+"," "));
        if(!m.find())return null;
        ZoneOffset offset=ZoneOffset.ofHours(-3);
        Instant start=published.atOffset(offset).toLocalDate().atTime(LocalTime.parse(m.group(4))).toInstant(offset);
        if(start.isBefore(published))start=start.plusSeconds(86400);
        if(!start.isAfter(published)||start.isAfter(published.plusSeconds(600)))return null;
        return new Five(id,m.group(1)+m.group(2),m.group(3).equals("CALL"),published,start,1);
    }
    final int minutes;
    final String post,pair;
    final boolean up;
    final Instant published,entry;
    Five(String post,String pair,boolean up,Instant published,Instant entry,int minutes){
        this.minutes=minutes;
        this.post=post;this.pair=pair;this.up=up;this.published=published;this.entry=entry;
    }
    Instant end(){return entry.plusSeconds(minutes*60L);}
    boolean upcoming(Instant now){return !now.isBefore(published)&&now.isBefore(entry);}
    static Five parse(String id,String raw,Instant published){
        Matcher m=SIGNAL.matcher(raw.replace("\ufe0f","").replace("&nbsp;"," ").replaceAll("[\\s\\p{Z}]+"," ").trim());
        if(!m.find())return null;
        ZoneId zone=ZoneId.of("Europe/Istanbul");
        LocalTime time=LocalTime.parse(m.group(2));
        ZonedDateTime start=published.atZone(zone).toLocalDate().atTime(time).atZone(zone);
        if(start.toInstant().isBefore(published))start=start.plusDays(1);
        Instant entry=start.toInstant();
        if(!entry.isAfter(published)||entry.isAfter(published.plusSeconds(600)))return null;
        return new Five(id,m.group(1),m.group(3).equals("Call UP"),published,entry,5);
    }
    static List<Five> read(String html){return read(html,false);}
    static List<Five> read(String html,boolean one){
        Map<String,Five> unique=new LinkedHashMap<>();
        for(String block:html.split("data-post=\"")){
            Matcher post=(one?ONE_POST:POST).matcher(block),date=DATE.matcher(block),body=BODY.matcher(block);
            if(!post.find()||!date.find()||!body.find())continue;
            try{
                String raw=body.group(1).replaceAll("<[^>]+>"," ");
                Instant published=OffsetDateTime.parse(date.group(1)).toInstant();
                Five f=one?minute(post.group(1),raw,published):parse(post.group(1),raw,published);
                if(f!=null)unique.put(f.post,f);
            }catch(DateTimeException ignored){}
        }
        List<Five> out=new ArrayList<>(unique.values());
        Collections.reverse(out);return out;
    }
}
