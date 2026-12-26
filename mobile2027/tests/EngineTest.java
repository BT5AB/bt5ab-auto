package com.bt5ab.auto2027;
import java.util.*;
public class EngineTest {
    static int count;
    static void check(boolean ok,String label){
        if(!ok)throw new AssertionError(label);
        System.out.println("PASS "+label);count++;
    }
    public static void main(String[] args){
        check(Engine.providerError(402).contains("402"),"plan mismatch");
        double[][] trend=new double[60][4];
        for(int i=0;i<60;i++) trend[i]=new double[]{1+i,2+i,1+i,2+i};
        check(Arrays.equals(Engine.baseVotes(trend),new int[]{0,1,1,0,1}),"phone EMA MACD price action RSI Bollinger");
        int[] expanded=Engine.analyze(trend,Engine.baseVotes(trend));
        check(expanded.length==24&&Engine.names.length==24,"24 readings");
        check(expanded[8]==1&&expanded[10]==1&&expanded[15]==1&&expanded[21]==1,"rising trend confirmation");
        int[] mix=new int[24];Arrays.fill(mix,0,6,1);
        check(Engine.confirmed(mix)==0,"no second confirmation");
        mix[8]=1;check(Engine.confirmed(mix)==1,"second confirmation");
        mix[8]=-1;check(Engine.confirmed(mix)==0,"opposing confirmation blocks");
        check(Engine.supported("quotex_live")&&Engine.supported("quotex")&&!Engine.supported("otc"),"only Quotex books");
        check(!Engine.matches("Quotex","other","quotex"),"reject other platform");
        for(double[] bar:trend)Arrays.fill(bar,1);
        check(Arrays.equals(Engine.baseVotes(trend),new int[5]),"flat bars give no votes");
        check(Arrays.equals(Engine.analyze(trend,Engine.baseVotes(trend)),new int[24]),"flat market neutral");
        check(Engine.matches("Quotex","Quotex","quotex"),"Quotex feed accepted");
        check(Engine.feedError("otc-key-or-plan").contains("الخطة"),"show feed plan error");
        check(!Engine.eligible(84.99,0,0),"block below 85");
        check(!Engine.eligible(85,0,0),"block exactly 85");
        check(Engine.eligible(85.01,0,0),"allow strictly over 85");
        check(Engine.eligible(100,0,0),"valid maximum");
        check(Engine.amountCents("٥",true,2000)==100,"Arabic 5 percent of 20 dollars");
        check(Engine.amountCents("2.5",true,1001)==25,"round exposure down");
        check(Engine.amountCents("3",false,0)==300,"fixed three dollars");
        for(int n:new int[]{1,2,3,4,5,10}){
            check(Engine.amountCents(""+n,true,2000)==20*n,"percent preset "+n);
            check(Engine.amountCents(""+n,false,0)==100*n,"dollar preset "+n);
        }
        for(String bad:new String[]{"0","-1","101","0.001",""}){
            try{Engine.amountCents(bad,true,10000);throw new AssertionError();}
            catch(IllegalArgumentException expected){check(true,"invalid percent "+bad);}
        }
        List<String> all=new ArrayList<>();
        for(int i=0;i<53;i++)all.add("pair"+i);
        for(int count:new int[]{0,1,2,3,10,53}){
            Set<String> saved=new HashSet<>(all.subList(0,count));saved.add("delisted");
            List<String> selected=new ArrayList<>(Engine.picks(all,saved));
            check(selected.equals(all.subList(0,count)),"persist and intersect "+count);
            Set<String> seen=new HashSet<>();
            for(int j=0;j<count;j+=3)seen.addAll(Engine.batch(selected,j));
            check(seen.equals(new HashSet<>(selected)),"scan only picks "+count);
        }
        check(Engine.serverPairs(Arrays.asList("EUR/USD OTC","USD/JPY OTC"),Collections.singleton("USDJPY_otc")).equals(Collections.singletonList("USD/JPY OTC")),"exact server scope");
        check(!Engine.eligible(Double.NaN,0,0),"missing payout");
        check(!Engine.eligible(101,0,0),"impossible payout");
        check(!Engine.eligible(91,60001,0),"expired quote");
        check(!Engine.eligible(91,0,60000),"expired candle");
        check(!Engine.eligible(91,0,-1),"future candle");
        check(!Engine.allowed(-401,100,500,1000),"risk before loss");
        check(Engine.allowed(-400,100,500,1000),"loss boundary");
        check(!Engine.allowed(1000,100,500,1000),"profit cap");
        check(Engine.settle(100,85,1,1,2)==85,"call win cents");
        check(Engine.settle(100,90,-1,1,2)==-100,"put loss");
        check(Engine.settle(100,90,1,2,2)==0,"draw");
        double[][] b=new double[21][4];
        for(int i=0;i<20;i++)b[i]=new double[]{10,12,9,i<10?10:11};
        b[20]=new double[]{9,11.9,8,11.5};
        int[] votes=Engine.votes(b,new int[]{1,1,1,0,0});
        check(votes[5]==1&&votes[6]==1&&votes[7]==1,"support, trend, false breakdown");
        check(Engine.consensus(votes)==1,"six confirmations");
        votes[0]=0;check(Engine.consensus(votes)==0,"five votes wait");
        b[20]=new double[]{12,13,9.5,10};
        votes=Engine.votes(b,new int[]{-1,-1,-1,-1,0});
        check(votes[5]==-1&&votes[7]==-1&&Engine.consensus(votes)==-1,"resistance and false breakout");
        b[20][3]=Double.NaN;
        try{Engine.votes(b,new int[5]);throw new AssertionError();}catch(IllegalArgumentException e){check(true,"reject corrupted bar");}
        check(Engine.decision(new int[]{1,-1,1},7,1,false)==0,"no weak majority");
        check(Engine.decision(new int[]{1,-1,1},5,-1,false)==1,"mask excludes opposing signal");
        check(Engine.decision(new int[]{1,-1,1},5,-1,true)==0,"trend veto");
        check(Engine.decision(new int[]{1,-1,1},2,-1,true)==-1,"one enabled strategy");
        check(Engine.decision(new int[]{1,1},0,1,false)==0,"empty strategy mask");
        for(int i=0;i<60;i++) trend[i]=new double[]{1+i,2+i,1+i,2+i};
        for(int frame:new int[]{1,3,5,15}){
            double[][] bars=Engine.aggregate(trend,frame);
            check(bars.length==60/frame&&bars[0][0]==1&&bars[0][1]==frame+1&&bars[0][2]==1&&bars[0][3]==frame+1,"OHLC "+frame+"m");
        }
        double[][] full=Arrays.copyOf(trend,61);full[60]=new double[]{61,62,61,62};
        check(Engine.strategies(full,Engine.analyze(full,Engine.baseVotes(full))).length==10,"strategy computation");
        check(Engine.size(100,3,20)==800,"bounded increases");
        check(Engine.nextStep(3,1,-1)==0&&Engine.nextStep(1,1,-1)==2,"one retry or repeat");
        check(Engine.nextStep(1,1,1)==0&&Engine.nextStep(0,0,-1)==0,"reset on win or disabled");
        check(!Engine.allowed(-500,Engine.size(100,3,20),1000,500),"daily cap stops escalation");
        check(Engine.validBalance(0)&&Engine.validBalance(0.01),"zero and positive balances");
        check(!Engine.validBalance(-1)&&!Engine.validBalance(Double.NaN)&&!Engine.validBalance(Double.POSITIVE_INFINITY),"reject invalid balances");
        check(Engine.riskError(200,200,1000).contains("10.00"),"stop exceeds entered balance");
        check(Engine.riskError(2000,200,1000).isEmpty(),"stop within balance");
        check(!Engine.riskError(2000,1200,1000).isEmpty(),"stake exceeds stop");
        check(Engine.nextStep(3,0,-200)==1&&Engine.size(200,1,10)==200&&Engine.nextStep(3,1,-200)==0,"M1 retry once at unchanged stake");
        System.out.println(count+" checks passed");
        if(args.length>0){
            Scanner in=new Scanner(System.in).useLocale(Locale.US);
            int[] base=new int[5];for(int i=0;i<5;i++)base[i]=in.nextInt();
            double[][] sample=new double[in.nextInt()][4];
            for(double[] bar:sample)for(int j=0;j<4;j++)bar[j]=in.nextDouble();
            in.close();
            System.out.println("Phone indicators on Render sample: "+Arrays.toString(Engine.baseVotes(sample)));
            System.out.println("Render candle count = "+sample.length+" ; votes = "+Arrays.toString(Engine.votes(sample,base)));
        }
    }
}
