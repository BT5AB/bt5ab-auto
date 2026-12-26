package com.bt5ab.auto2027;

public final class Engine {
    public static final String QX="Quotex", PO="Pocket Option";
    public static boolean matches(String platform,String book,String venue){
        return platform.equals(book) && ((QX.equals(platform)&&"quotex".equals(venue))||
            (PO.equals(platform)&&"otc".equals(venue)));
    }
    public static String feedError(String code){
        switch(code){
            case "otc-key-or-plan":return "رفض مزوّد البيانات المفتاح أو الخطة";
            case "limit":return "نفدت حصة طلبات البيانات";
            case "otc-unavailable":return "مصدر الأسعار غير مهيّأ";
            case "payout-unavailable":return "العائد غير متاح أو السوق مغلق";
            case "otc-closed":return "السوق مغلق";
            case "payout-low":return "العائد دون ٨٥٪";
            default:return "بيانات غير متاحة";
        }
    }
    static String providerError(int code){
        switch(code){
            case 401:return "مفتاح غير صالح أو بريد غير مؤكّد";
            case 402:return "402 • راجع دعم OTCharts لتصحيح الخطة";
            case 403:return "الأصل أو السوق خارج الخطة";
            case 429:return "تم تجاوز حصة البيانات";
            default:return "تعذر الحصول على بيانات OTCharts • "+code;
        }
    }
    // Same recurrence as analysis.js for phone-only, read-only OTC snapshots.
    static int[] baseVotes(double[][] b){
        int n=b.length;
        if(n<60)throw new IllegalArgumentException();
        double e12=b[0][3],e26=e12,e20=e12,e50=e12,sig=0,g=0,l=0,mean=0,var=0;
        for(int i=0;i<n;i++){
            double[] row=b[i];
            for(double x:row)if(!(x>0)||!Double.isFinite(x))throw new IllegalArgumentException();
            double c=row[3];
            if(row[1]<Math.max(row[0],c)||row[2]>Math.min(row[0],c))throw new IllegalArgumentException();
            e12+=(c-e12)*2/13;e26+=(c-e26)*2/27;e20+=(c-e20)*2/21;e50+=(c-e50)*2/51;
            sig+=(e12-e26-sig)*.2;
            if(i>0){
                double delta=c-b[i-1][3];
                g=(i<=14?g:g*13/14)+Math.max(delta,0)/14;
                l=(i<=14?l:l*13/14)+Math.max(-delta,0)/14;
            }
            if(i>=n-20)mean+=c/20;
        }
        for(int i=n-20;i<n;i++)var+=Math.pow(b[i][3]-mean,2)/20;
        double r=g+l==0?50:100*g/(g+l),c=b[n-1][3],sd=Math.sqrt(var);
        return new int[]{r>50&&r<70?1:r<50&&r>30?-1:0,(int)Math.signum(e12-e26-sig),
            e20>e50&&c>e20?1:e20<e50&&c<e20?-1:0,
            sd>0&&c>mean+2*sd?1:sd>0&&c<mean-2*sd?-1:0,
            c>b[n-2][1]?1:c<b[n-2][2]?-1:0};
    }
    // Bars in ascending order. Last bar must be closed. The five base
    // votes are RSI14, MACD, EMA20/50, Bollinger and price action.
    public static int[] votes(double[][] bars, int[] base) {
        int n=bars.length-1;
        if(n<20 || base.length!=5) throw new IllegalArgumentException();
        int[] v=java.util.Arrays.copyOf(base,8);
        double low=Double.MAX_VALUE,high=0,old=0,recent=0;
        for(int i=n-20;i<=n;i++){
            double[] b=bars[i];
            for(double x:b) if(!Double.isFinite(x)||x<=0) throw new IllegalArgumentException();
            if(b[1]<Math.max(b[0],b[3])||b[2]>Math.min(b[0],b[3])) throw new IllegalArgumentException();
            if(i==n) break;
            low=Math.min(low,b[2]); high=Math.max(high,b[1]);
            if(i<n-10) old+=b[3]; else recent+=b[3];
        }
        double[] last=bars[n];
        double c=last[3], margin=(high-low)*0.08;
        boolean support=last[2]<=low+margin && c>low && c>last[0];
        boolean resistance=last[1]>=high-margin && c<high && c<last[0];
        v[5]=support?1:resistance?-1:0;
        v[6]=recent>old && c>recent/10?1:recent<old && c<recent/10?-1:0;
        if(c>low && c<high && (last[2]<low)!=(last[1]>high)) v[7]=last[2]<low?1:-1;
        return v;
    }
    public static int consensus(int[] votes){
        int up=0,down=0;
        for(int v:votes){if(v==1)up++;else if(v==-1)down++;else if(v!=0)return 0;}
        return votes.length!=8?0:up>=6?1:down>=6?-1:0;
    }
    public static boolean eligible(double payout,long age,long barAge){
        return payout>=85 && payout<=100 && age>=0 && age<=60000 && barAge>=0 && barAge<60000;
    }
    public static boolean allowed(long net,long stake,long loss,long profit){
        return stake>0 && loss>0 && profit>0 && net-stake>=-loss && net<profit;
    }
    public static long settle(long stake,double payout,int side,double open,double close){
        if(!eligible(payout,0,0)||Math.abs(side)!=1||!(open>0&&close>0)||!Double.isFinite(open+close))throw new IllegalArgumentException();
        return open==close?0:(close-open)*side>0?Math.round(stake*payout/100):-stake;
    }
}
