package com.bt5ab.auto2027;

import android.content.Context;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.animation.ValueAnimator;
import android.os.*;

final class Finish extends GradientDrawable {
    final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    final Matrix matrix=new Matrix();
    final float radius;
    final boolean light;
    final PowerManager power;
    LinearGradient beam;
    Finish(Context context,boolean light,float radius){
        super(Orientation.TL_BR,light?new int[]{0xffa0fff0,0xff53d7ef,0xffa99aff}:
            new int[]{0xff212949,0xff151d36,0xff11182d});
        this.radius=radius;this.light=light;
        power=context.getSystemService(PowerManager.class);
        setCornerRadius(radius);setStroke(2,light?0xffbffffa:0xff424f7c);
    }
    protected void onBoundsChange(Rect r){
        super.onBoundsChange(r);
        beam=new LinearGradient(0,0,Math.max(48,r.width()*.35f),-r.height()*.3f,
            new int[]{0x00ffffff,light?0x80ffffff:0x324cfde4,0x00ffffff},null,Shader.TileMode.CLAMP);
        paint.setShader(beam);
    }
    public void draw(Canvas c){
        super.draw(c);
        Rect r=getBounds();if(r.isEmpty())return;
        float phase=.49f;
        if(getCallback() instanceof View){
            View v=(View)getCallback();
            if(v.isShown()&&v.hasWindowFocus()&&ValueAnimator.areAnimatorsEnabled()&&!power.isPowerSaveMode()){
                phase=((SystemClock.uptimeMillis()+v.getTop()*2L)%4200)/4200f;
                v.postInvalidateDelayed(50);
            }
        }
        matrix.setTranslate((phase*1.8f-.55f)*r.width(),0);
        beam.setLocalMatrix(matrix);
        c.drawRoundRect(r.left,r.top,r.right,r.bottom,radius,radius,paint);
    }
}
