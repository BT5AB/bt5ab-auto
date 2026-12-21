"""Isolated browser test of the packaged Arabic UI. The broker and Android bridge are fixtures."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import sys
root=Path(__file__).resolve().parents[1]/'assets'
origin='https://appassets.androidplatform.net/'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':375,'height':810},locale='ar')
    page.route('**/*',lambda route:route.fulfill(path=root/route.request.url[len(origin):]) if route.request.url.startswith(origin) and (root/route.request.url[len(origin):]).is_file() else route.abort())
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("""window.BT5AB={view(){},running(){},call(i,op,data){
      const x=op==='accounts'?{data:[{status:'active',account_type:'demo',account_id:'VRTC90000',balance:321.23,currency:'USD'}]}:
      op==='otp'?{data:{url:'wss://api.derivws.com/trading/v1/options/ws/demo?otp=fixture'}}:{members:[]};
      setTimeout(()=>window.returnBT(i,JSON.stringify(x)),5);
    }};
    window.WebSocket=class {
      constructor(){this.readyState=1;setTimeout(()=>this.onopen(),10)}
      close(){this.readyState=3;this.onclose()}
      send(raw){const b=JSON.parse(raw),time=Math.floor(Date.now()/1000);
       const reply={contracts_for:{available:['CALL','PUT'].map(contract_type=>({contract_type,min_contract_duration:'15s',max_contract_duration:'1d',expiry_type:'intraday'}))},req_id:b.req_id,echo_req:b,time,active_symbols:['frxEURUSD','frxAUDJPY','R_100'].map(underlying_symbol=>({underlying_symbol,market:underlying_symbol==='R_100'?'synthetic_index':'forex',exchange_is_open:underlying_symbol==='frxAUDJPY'?1:0,is_trading_suspended:0})),
       balance:{loginid:'VRTC90000',balance:321.23,currency:'USD'},
       candles:Array.from({length:100},(_,i)=>({close:1.04+Math.sin(i/8)*0.01,open:1.04+Math.sin((i-1)/8)*0.01,high:1.042+Math.sin(i/8)*0.01,low:1.038+Math.sin(i/8)*0.01,epoch:time-60*(100-i)}))};
       setTimeout(()=>this.onmessage({data:JSON.stringify(reply)}),5);
      }
    };""")
    page.goto(origin+'index.html')
    page.set_default_timeout(2800)
    try:
        expect(page.locator('#pricing')).to_contain_text('مغلق')
        assert page.locator('#cash').inner_text()=='—'
        for tab in ['home','settings','team','log','link']:
            page.click('[data-tab='+tab+']')
            assert page.evaluate('document.body.scrollWidth<=innerWidth'),tab
        page.fill('#app','local-fixture')
        page.fill('#token','fake-demo-only')
        page.click('#accounts')
        page.select_option('#account','VRTC90000')
        page.click('#connect')
        expect(page.locator('#cash')).to_contain_text('321.23')
        page.click('#start')
        expect(page.locator('#notice')).to_contain_text('لا يوجد عقد')
        assert not page.locator('dialog[open]').count()
        page.click('[data-tab=settings]')
        page.click('#all')
        page.fill('#stake','2')
        page.fill('#loss','4')
        page.click('#save')
        page.click('#start')
        page.locator('dialog[open]').wait_for()
        assert 'AUD/JPY' in page.locator('#summary').inner_text()
        assert 'EUR/USD' not in page.locator('#summary').inner_text()
        page.click('#yes')
        page.click('#stop')
        assert 'fake-demo-only' not in page.evaluate('JSON.stringify(localStorage)')
        page.reload()
        expect(page.locator('#pricing')).to_contain_text('مغلق')
        page.click('[data-tab=link]')
        page.fill('#app','local-fixture');page.fill('#token','fake-demo-only')
        page.click('#accounts');page.select_option('#account','VRTC90000');page.click('#connect')
        expect(page.locator('#cash')).to_contain_text('321.23')
        page.click('[data-tab=settings]')
        assert page.locator('#stake').input_value()=='2'
        assert page.locator('#forex input:checked').count()==2
        assert page.locator('#indices input:checked').count()==0
        assert not errors,errors
        print('OK UI, session, persistence, no saved PAT or implicit index')
    finally:
        print('Page errors:',errors)
        if len(sys.argv)>1:page.screenshot(path=sys.argv[1])
        browser.close()
