package com.bt5ab.auto2027;

import android.animation.ValueAnimator;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetFileDescriptor;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.media.*;
import android.os.SystemClock;
import android.view.*;
import android.widget.*;
import java.io.InputStream;

final class Opening extends FrameLayout {
    private final Scene scene;
    private final SharedPreferences prefs;
    private final Runnable next;
    private final Button sound;
    private MediaPlayer player;
    private boolean closed, muted;
    private final Runnable end=this::finish;

    Opening(Context context,Runnable next){
        super(context);
        this.next=next;
        prefs=context.getSharedPreferences("opening",Context.MODE_PRIVATE);
        muted=prefs.getBoolean("silent",false);
        setLayoutDirection(LAYOUT_DIRECTION_LTR);
        setBackgroundColor(0xff02111c);
        scene=new Scene(context);
        addView(scene,-1,-1);
        sound=control(Gravity.LEFT);
        updateSound();
        sound.setOnClickListener(v->{
            muted=!muted;
            prefs.edit().putBoolean("silent",muted).apply();
            updateSound();
        });
        Button skip=control(Gravity.RIGHT);
        skip.setText("تخطّي");
        skip.setOnClickListener(v->finish());
    }
    private Button control(int side){
        float d=getResources().getDisplayMetrics().density;
        Button b=new Button(getContext());
        b.setTextColor(0xffefffff);b.setTextSize(14);
        b.setPadding(0,0,0,0);
        GradientDrawable bg=new GradientDrawable();
        bg.setCornerRadius(24*d);bg.setStroke(Math.round(d),0x508bdedc);
        bg.setColor(0xb4041824);b.setBackground(bg);
        LayoutParams lp=new LayoutParams((int)(98*d),(int)(48*d),Gravity.BOTTOM|side);
        int gap=(int)(20*d);lp.setMargins(gap,0,gap,gap);
        addView(b,lp);return b;
    }
    private void updateSound(){
        sound.setText(muted?"تشغيل الصوت":"كتم الصوت");
        if(player!=null)player.setVolume(muted?0:.75f,muted?0:.75f);
    }
    void start(){
        if(closed||scene.begin!=0)return;
        if(!ValueAnimator.areAnimatorsEnabled()){finish();return;}
        try(AssetFileDescriptor fd=getContext().getAssets().openFd("intro.mp3")){
            player=new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            player.setDataSource(fd.getFileDescriptor(),fd.getStartOffset(),fd.getLength());
            player.prepare();updateSound();player.start();
        }catch(Exception unavailable){release();sound.setVisibility(GONE);}
        scene.begin=SystemClock.uptimeMillis();scene.invalidate();
        postDelayed(end,4380);
    }
    private void release(){if(player!=null){player.release();player=null;}}
    void close(){closed=true;removeCallbacks(end);release();}
    void finish(){if(!closed){close();next.run();}}
    @Override protected void onDetachedFromWindow(){close();super.onDetachedFromWindow();}

    private static final class Scene extends View {
        private static final int MINT=0xff27f3db, SILVER=0xffe0f4ff;
        private static final float[] LEVEL={0,2,1,5,8,5,6,4,7,11,9,14,15,11,9,12,11,16,14,17,21,18,20,25,23,24,28,26,31,35};
        private final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
        private final Typeface bold=Typeface.create("sans-serif-black",Typeface.BOLD);
        private final Path curve=new Path();
        private final Matrix matrix=new Matrix();
        private Bitmap sky;
        private RadialGradient light,center;
        long begin;
        Scene(Context context){
            super(context);
            try(InputStream in=context.getAssets().open("night.png")){sky=BitmapFactory.decodeStream(in);}
            catch(java.io.IOException ignored){}
        }
        @Override protected void onSizeChanged(int w,int h,int ow,int oh){
            if(w<1||h<1)return;
            light=new RadialGradient(.86f*w,.12f*h,w*.76f,0xffa5ffff,0x0010ddff,Shader.TileMode.CLAMP);
            center=new RadialGradient(w*.5f,h*.45f,w*.55f,0xff0ceeca,0x000793ae,Shader.TileMode.CLAMP);
            if(sky!=null){
                float scale=Math.max((float)w/sky.getWidth(),(float)h/sky.getHeight());
                matrix.setScale(scale,scale);matrix.postTranslate(w-sky.getWidth()*scale,0);
            }
        }
        float clamp(float v){return Math.max(0,Math.min(1,v));}
        float ease(float v){float x=clamp(v);return x*x*(3-2*x);}
        void ink(int color,float opacity){
            p.setStyle(Paint.Style.FILL);p.setColor(color);p.setAlpha((int)(255*clamp(opacity)));
        }
        void label(Canvas c,String text,float size,float y,int color,float a,float tracking){
            ink(color,a);p.setTextSize(size);p.setTextAlign(Paint.Align.CENTER);
            p.setLetterSpacing(tracking);c.drawText(text,0,y,p);p.setLetterSpacing(0);
        }
        void glow(Canvas c,Shader shader,float a){
            ink(Color.WHITE,a);p.setShader(shader);c.drawRect(0,0,getWidth(),getHeight(),p);p.setShader(null);
        }
        @Override protected void onDraw(Canvas c){
            if(begin==0)return;
            float t=(SystemClock.uptimeMillis()-begin)/1000f;
            float w=getWidth(),h=getHeight(),u=Math.min(w/400f,h/670f);
            if(w<=0||h<=0)return;
            float flash=(float)Math.exp(-Math.abs(t-.47f)*7);
            ink(Color.WHITE,.66f+.34f*flash);
            if(sky!=null)c.drawBitmap(sky,matrix,p);
            glow(c,light,flash*.51f);
            glow(c,center,.11f*ease(t/.9f));
            // Illustrative chart, deliberately without an asset, quote or signal.
            float step=w/(LEVEL.length-1),base=h*.762f,k=h*.0041f;
            ink(MINT,.11f*ease(t/.7f));p.setStrokeWidth(u*.65f);
            for(int i=0;i<=14;i++)c.drawLine(w*i/14,h*.54f,w*i/14,h*.81f,p);
            for(int i=0;i<9;i++)c.drawLine(0,h*(.55f+i*.03f),w,h*(.55f+i*.03f),p);
            float head=clamp((t-.1f)/2.55f)*(LEVEL.length-1);
            curve.rewind();curve.moveTo(0,base);
            float hx=0,hy=base;
            for(int i=1;i<LEVEL.length;i++){
                float f=ease((head-i+1)*1.25f);
                if(f<=0)break;
                float x=step*(i-.5f),a=base-k*LEVEL[i-1],b=a+(base-k*LEVEL[i]-a)*f;
                float top=Math.min(a,b),bottom=Math.max(a,b);
                int color=b<a?MINT:SILVER;
                ink(color,.88f*f);p.setStrokeWidth(1.1f*u);
                c.drawLine(x,top-k*(1+i%3)*f,x,bottom+k*(1+i%2)*f,p);
                c.drawRoundRect(x-step*.25f,top,x+step*.25f,bottom,u,u,p);
                hx=x;hy=b+5*k;curve.lineTo(x,hy);
            }
            ink(MINT,.65f);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(u);c.drawPath(curve,p);
            ink(MINT,.22f);c.drawCircle(hx,hy,7*u,p);ink(SILVER,.94f);c.drawCircle(hx,hy,2*u,p);
            for(int i=0;i<45;i++){
                float phase=(i*.618f+t*.094f)%1;
                ink(MINT,.42f*(float)Math.sin(phase*Math.PI));
                c.drawCircle(w*((i*37)%97)/97,h*(.77f-phase*.62f),u*(.55f+i%3*.3f),p);
            }
            c.save();c.translate(w/2,h*.399f);c.scale(u,u);
            float rise=ease((t-.28f)/.85f);
            c.save();c.scale(.82f+.18f*rise,.82f+.18f*rise);
            ink(MINT,.28f*rise);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(.85f);
            c.drawCircle(0,0,99,p);c.drawCircle(0,0,105,p);
            for(int i=0;i<60;i++){
                c.rotate(6);c.drawLine(0,-99,0,i%5==0?-92:-96,p);
            }
            ink(MINT,.86f*rise);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(2);
            c.drawArc(-105,-105,105,105,90*t,66,false,p);
            c.drawArc(-105,-105,105,105,90*t+180,30,false,p);
            ink(SILVER,rise);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(7);
            c.drawRoundRect(-61,-60,39,39,18,18,p);
            c.translate(15*(1-rise),15*(1-rise));
            ink(MINT,rise);c.drawRoundRect(-46,-44,66,66,20,20,p);
            for(int i=0;i<3;i++){
                float x=-14+24*i,y=-10-i*6,len=11*ease((t-.55f-.11f*i)/.38f);
                ink(0xff03132b,rise);p.setStrokeWidth(2.5f);
                c.drawLine(x,y-len-4,x,y+len+4,p);
                c.drawRoundRect(x-7,y-len,x+7,y+len,1,1,p);
            }
            p.setTypeface(bold);label(c,"BT5",48,52,0xff03132b,rise,-.045f);c.restore();
            float title=ease((t-.85f)/.68f);
            p.setTypeface(Typeface.DEFAULT_BOLD);
            label(c,"BT5 النسخ",32,149+9*(1-title),Color.WHITE,title,0);
            p.setTypeface(Typeface.DEFAULT);
            label(c,"AUTO COPY   /   2027",11,176,MINT,title,.20f);
            c.restore();
            ink(MINT,.2f);c.drawRect(0,h-3*u,w,h,p);
            ink(MINT,.9f);c.drawRect(0,h-3*u,w*clamp(t/4.32f),h,p);
            ink(0xff090b0f,ease((t-3.97f)/.41f));c.drawRect(0,0,w,h,p);
            if(t<4.38f)postInvalidateOnAnimation();
        }
    }
}
