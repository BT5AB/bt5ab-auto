package com.bt5ab.auto2027;
import android.content.Context;
import android.view.View;
import android.graphics.*;
import java.util.Locale;

final class Candles extends View {
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float unit;
    private double[][] bars;
    Candles(Context context){super(context);unit=getResources().getDisplayMetrics().density;setVisibility(GONE);}
    void update(double[][] sample){
        if(sample==bars)return;
        bars=sample;setVisibility(sample==null?GONE:VISIBLE);invalidate();
    }
    protected void onDraw(Canvas c){
        if(bars==null)return;
        double high=0,low=Double.MAX_VALUE;
        for(double[] b:bars){high=Math.max(high,b[1]);low=Math.min(low,b[2]);}
        float width=getWidth()-76*unit,height=getHeight()-30*unit;
        if(width<=0||height<=0)return;
        double scale=height/Math.max(1e-9,high-low);
        ink.setTextSize(11*unit);ink.setTypeface(Typeface.MONOSPACE);
        for(int i=0;i<=4;i++){
            float y=15*unit+i*height/4;
            ink.setColor(0xff2d3239);ink.setStrokeWidth(unit);c.drawLine(0,y,width,y,ink);
            ink.setColor(0xffbbc2cd);
            c.drawText(String.format(Locale.US,"%.5f",high-i*(high-low)/4),width+6*unit,y+4*unit,ink);
        }
        float step=width/bars.length;
        for(int i=0;i<bars.length;i++){
            double[] b=bars[i];float x=step*(i+.5f);
            ink.setColor(b[3]>=b[0]?0xffe6ecf5:0xff858e9f);
            ink.setStrokeWidth(unit);
            c.drawLine(x,15*unit+(float)((high-b[1])*scale),x,15*unit+(float)((high-b[2])*scale),ink);
            float y=15*unit+(float)((high-Math.max(b[0],b[3]))*scale);
            c.drawRect(x-step*.33f,y,x+step*.33f,y+Math.max(unit,(float)(Math.abs(b[0]-b[3])*scale)),ink);
        }
    }
}
