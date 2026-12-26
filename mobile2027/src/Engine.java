package com.bt5ab.auto2027;

public final class Engine {
    public static final String QX="Quotex";
    public static boolean matches(String platform,String book,String venue){
        return QX.equals(platform)&&QX.equals(book)&&"quotex".equals(venue);
    }
    static boolean validBalance(double amount){return Double.isFinite(amount)&&amount>=0;}
    static boolean supported(String venue){return "quotex".equals(venue)||"quotex_live".equals(venue);}
    static final String[] names={"RSI 14","MACD","EMA 20/50","Bollinger","حركة السعر","الدعم والمقاومة","الاتجاه","الاختراق الكاذب",
        "SMA 10/30","WMA 14","ROC 12","Stochastic %K","Williams %R","CCI 20","Donchian 20","DMI 14",
        "قناة كيلتنر","نقطة الارتكاز","ابتلاع الشمعة","شمعة المطرقة والنجمة","كسر الشمعة الداخلية","إيشيموكو • التحويل والأساس","Aroon 14","زخم 5"};
    static double mean(double[][] b,int n,int length){
        double total=0;for(int i=n-length+1;i<=n;i++)total+=b[i][3];return total/length;
    }
    static double extreme(double[][] b,int n,int len,int col){
        double x=b[n][col];
        for(int i=n-len+1;i<n;i++)x=col==1?Math.max(x,b[i][col]):Math.min(x,b[i][col]);return x;
    }
    static int sign(double x){return (int)Math.signum(x);}
    static double midpoint(double[][] b,int n,int len){return (extreme(b,n,len,1)+extreme(b,n,len,2))/2;}
    static int[] analyze(double[][] b,int[] base){
        if(b.length<60)throw new IllegalArgumentException();
        int[] v=java.util.Arrays.copyOf(votes(b,base),names.length);
        int n=b.length-1;
        double[] a=b[n],p=b[n-1],q=b[n-2];
        double c=a[3],o=a[0],w=0,typ=0,dev=0,plus=0,minus=0,tr=0,ema=b[0][3];
        int hi=n,lo=n;
        for(int i=1;i<=n;i++){
            ema+=(b[i][3]-ema)*2/21;
            if(i>n-20)typ+=(b[i][1]+b[i][2]+b[i][3])/60;
            if(i<=n-14)continue;
            w+=b[i][3]*(i-n+14)/105;
            double u=b[i][1]-b[i-1][1],d=b[i-1][2]-b[i][2];
            if(u>0&&u>d)plus+=u;
            if(d>0&&d>u)minus+=d;
            tr+=Math.max(b[i][1],b[i-1][3])-Math.min(b[i][2],b[i-1][3]);
            if(b[i][1]>=b[hi][1])hi=i;
            if(b[i][2]<=b[lo][2])lo=i;
        }
        for(int i=n-19;i<=n;i++)dev+=Math.abs((b[i][1]+b[i][2]+b[i][3])/3-typ)/20;
        double range=b[hi][1]-b[lo][2],k=range>0?(c-b[lo][2])/range:0.5;
        double cci=dev>Math.ulp(c)*10?((a[1]+a[2]+c)/3-typ)/(.015*dev):0;
        v[8]=sign(mean(b,n,10)-mean(b,n,30));
        v[9]=Math.abs(c-w)>Math.ulp(c)*10?sign(c-w):0;
        v[10]=sign(c/b[n-12][3]-1);
        v[11]=k>.8?1:k<.2?-1:0;
        double wr=100*(k-1);
        v[12]=wr<-80?1:wr>-20?-1:0;
        v[13]=cci>100?1:cci< -100?-1:0;
        v[14]=c>extreme(b,n-1,20,1)?1:c<extreme(b,n-1,20,2)?-1:0;
        v[15]=tr>0?sign(plus/tr-minus/tr):0;
        v[16]=tr>0&&Math.abs(c-ema)>2*tr/14?sign(c-ema):0;
        v[17]=sign(c-(p[1]+p[2]+p[3])/3);
        v[18]=p[3]<p[0]&&o<=p[3]&&c>=p[0]?1:p[3]>p[0]&&o>=p[3]&&c<=p[0]?-1:0;
        double body=Math.abs(c-o),lower=Math.min(c,o)-a[2],upper=a[1]-Math.max(c,o);
        v[19]=body==0?0:lower>=2*body&&upper<body?1:upper>=2*body&&lower<body?-1:0;
        v[20]=p[1]<q[1]&&p[2]>q[2]?(c>q[1]?1:c<q[2]?-1:0):0;
        v[21]=sign(midpoint(b,n,9)-midpoint(b,n,26));
        v[22]=sign(hi-lo);
        v[23]=sign(c-b[n-5][3]);
        return v;
    }
    static int confirmed(int[] v){
        if(v.length!=names.length)return 0;
        int side=consensus(java.util.Arrays.copyOf(v,8)),balance=0;
        for(int i=8;i<v.length;i++)balance+=v[i];
        return side*balance>0?side:0;
    }
    static String report(int[] v){
        StringBuilder s=new StringBuilder();
        for(int i=0;i<names.length;i++)s.append(names[i]).append("    •    ").append(v[i]>0?"↑ صعود":v[i]<0?"↓ هبوط":"حياد").append("\n");
        return s.toString();
    }
    public static String feedError(String code){
        switch(code){
            case "otc-key-or-plan":return "رفض مزوّد البيانات المفتاح أو الخطة";
            case "limit":return "نفدت حصة طلبات البيانات";
            case "otc-unavailable":return "مصدر الأسعار غير مهيّأ";
            case "payout-unavailable":return "العائد غير متاح أو السوق مغلق";
            case "otc-closed":return "السوق مغلق";
            case "payout-low":return "العائد لا يتجاوز ٨٥٪";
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
    static String riskError(long balance,long stake,long stop){
        if(stake>stop)return "مبلغ الصفقة أكبر من وقف الخسارة.";
        if(balance>0&&stop>balance)return "وقف الخسارة "+dollars(stop)+" $ أكبر من رصيد المحاكاة "+dollars(balance)+" $. راجع الرصيد أو خفّض الوقف.";
        return "";
    }
    private static String dollars(long cents){return java.math.BigDecimal.valueOf(cents,2).toPlainString();}
    static long amountCents(String raw,boolean percent,long balance){
        java.math.BigDecimal n=new java.math.BigDecimal(raw.trim().replace('٫','.').replace(',','.'));
        if(n.signum()<=0||n.scale()>2||n.scale()<0||n.compareTo(java.math.BigDecimal.valueOf(percent?100:1000000))>0)
            throw new IllegalArgumentException();
        long cents=percent?n.multiply(java.math.BigDecimal.valueOf(balance)).movePointLeft(2)
            .setScale(0,java.math.RoundingMode.DOWN).longValueExact():n.movePointRight(2).longValueExact();
        if(cents<1)throw new IllegalArgumentException();
        return cents;
    }
    static java.util.LinkedHashSet<String> picks(java.util.Collection<String> catalog,java.util.Set<String> saved){
        java.util.LinkedHashSet<String> out=new java.util.LinkedHashSet<>(catalog);
        out.retainAll(saved);return out;
    }
    static java.util.List<String> serverPairs(java.util.List<String> allowed,java.util.Set<String> selected){
        java.util.List<String> out=new java.util.ArrayList<>();
        for(String name:allowed){
            String code=name.replace("/","").replace(" OTC","_otc");
            if(selected.contains(code)&&!out.contains(name))out.add(name);
        }
        return out;
    }
    static java.util.List<String> batch(java.util.List<String> pairs,int cursor){
        java.util.List<String> out=new java.util.ArrayList<>();
        for(int j=0;j<Math.min(3,pairs.size());j++)out.add(pairs.get((cursor+j)%pairs.size()));
        return out;
    }
    public static boolean eligible(double payout,long age,long barAge){
        return payout>85 && payout<=100 && age>=0 && age<=60000 && barAge>=0 && barAge<60000;
    }
    public static boolean allowed(long net,long stake,long loss,long profit){
        return stake>0 && loss>0 && profit>0 && net-stake>=-loss && net<profit;
    }
    public static long settle(long stake,double payout,int side,double open,double close){
        // Previously opened 85% simulations must still settle after an upgrade.
        if(!(payout>=85&&payout<=100)||Math.abs(side)!=1||!(open>0&&close>0)||!Double.isFinite(open+close))throw new IllegalArgumentException();
        return open==close?0:(close-open)*side>0?Math.round(stake*payout/100):-stake;
    }
    static final String[] systems={"تأكيد المحرك • ٢٤ قراءة","SuperTrend • زخم","سحب السيولة والابتلاع","CCI • عودة الاتجاه","RSI + EMA","تقاطع MACD","انعكاس بولينجر","انعكاس Stochastic","ارتداد الدعم والمقاومة","اختراق كاذب"};
    static int[] strategies(double[][] b,int[] v){
        int n=b.length-1;
        double[][] prev=java.util.Arrays.copyOf(b,n);
        int[] p=analyze(prev,baseVotes(prev));
        double atr=0,upper=0,lower=0;
        int dir=0;
        for(int i=1;i<=n;i++){
            double h=b[i][1],l=b[i][2],c=b[i-1][3];
            atr=(atr*9+Math.max(h-l,Math.max(h-c,c-l)))/10;
            double u=(h+l)/2+3*atr,d=(h+l)/2-3*atr;
            if(i==1||c>upper||u<upper)upper=u;
            if(i==1||c<lower||d>lower)lower=d;
            if(b[i][3]>upper)dir=1;else if(b[i][3]<lower)dir=-1;
        }
        double gain=0,drop=0;
        for(int i=n-13;i<=n;i++){
            double diff=b[i][3]-b[i-1][3];gain+=Math.max(0,diff);drop+=Math.max(0,-diff);
        }
        int rsi=gain>drop*7/3?-1:drop>gain*7/3?1:0;
        int slope=sign(mean(b,n,20)-mean(b,n,50));
        return new int[]{confirmed(v),dir==v[23]?dir:0,v[7]==v[18]?v[7]:0,
            v[13]==0&&-p[13]==slope?slope:0,rsi==slope?rsi:0,
            v[1]*p[1]<=0?v[1]:0,v[3]==0?-p[3]:0,v[11]==0?-p[11]:0,v[5],v[7]};
    }
    static int decision(int[] signals,int mask,int trend,boolean filter){
        int sum=0,active=0;
        for(int i=0;i<signals.length;i++)if((mask&(1<<i))!=0){sum+=signals[i];active++;}
        if(active==0||Math.abs(sum)<Math.min(2,active))return 0;
        int side=sign(sum);
        return filter&&side!=trend?0:side;
    }
    static double[][] aggregate(double[][] source,int frame){
        if(frame!=1&&frame!=3&&frame!=5&&frame!=15)throw new IllegalArgumentException();
        if(source.length%frame!=0)throw new IllegalArgumentException();
        double[][] out=new double[source.length/frame][];
        for(int i=0;i<out.length;i++){
            double[] r=source[i*frame].clone();
            for(int j=1;j<frame;j++){
                double[] next=source[i*frame+j];r[1]=Math.max(r[1],next[1]);r[2]=Math.min(r[2],next[2]);r[3]=next[3];
            }
            out[i]=r;
        }
        return out;
    }
    static long size(long base,int step,int factor){
        if(step<0||step>3||factor<10||factor>30||base<1||base>100000000)throw new IllegalArgumentException();
        while(step-->0)base=base*factor/10;
        return base;
    }
    static int nextStep(int mode,int step,long pnl){
        if(mode==0||pnl>=0||mode==3&&step==1)return 0;
        return step+1;
    }
}
