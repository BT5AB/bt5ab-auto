"""Isolated local HTML fixtures with a strict network deny list. No user session."""
from pathlib import Path
from playwright.sync_api import sync_playwright
js=(Path(__file__).resolve().parents[1]/'assets/screen-check.js').read_text()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium')
    page=browser.new_page(viewport={'width':390,'height':800})
    page.route('**/*',lambda r:r.fulfill(status=200,content_type='text/html',body='<html><body></body></html>'))
    def check(body, path='https://quotex.com/en/demo-trade'):
        page.goto(path)
        page.set_content("<script>window.taps=0;document.addEventListener('click',()=>window.taps++)</script>"+body)
        html=page.content()
        result=page.evaluate(js)
        assert page.content()==html and page.evaluate('window.taps')==0
        if result is not None:
            assert set(result)=={'demo','real','otc','up','down','overlap','amountLabel','timeLabel','minuteLabel'}
            assert all(type(v)==bool or type(v)==int and 0<=v<=2 for v in result.values())
        return result
    english='<div>Demo</div><span>GBP/USD (OTC)</span><div>Investment<input value="321.91"></div><div>Time</div><b>00:01:00</b><button><span>Buy</span></button><button>Sell</button>'
    a=check(english)
    assert a['demo'] and a['otc'] and a['up']==a['down']==1 and a['amountLabel'] and a['minuteLabel']
    assert check(english,'https://example.org/en/trade') is None
    assert check(english,'https://quotex.com/en/sign-in') is None
    assert check(english+'<input type=password>') is None
    assert check(english+'<button>Buy</button>')['up']==2
    a=check('<div>حقيقي</div><button>صعود</button><a role="button">هبوط</a><button hidden>شراء</button><label>الوقت</label><div>٠٠:٠١:٠٠</div>','https://quotex.com/ar/trade')
    assert a['real'] and not a['demo'] and a['up']==a['down']==1 and a['timeLabel'] and a['minuteLabel']
    a=check('<button disabled>Buy</button><button>Sell</button><span>01:00</span><div style="position:fixed;inset:0;background:red"></div>')
    assert not a['up'] and not a['down'] and not a['minuteLabel']
    a=check('<button><span>Buy</span><span>Sell</span></button>')
    assert a['overlap']
    browser.close()
    print('8 isolated fixtures passed, no DOM writes or clicks')
