"""Read an actual Render auto-scan capture from stdin for the JVM smoke test."""
import sys,json
d=json.load(sys.stdin)['results'][0]['data']
assert d['symbol']=='EUR/USD' and d['interval']=='1min' and d['timezone']=='UTC'
assert d['source'] in ('Twelve Data','Yahoo Finance')
print(*(d['analysis']['votes'][k] for k in ('RSI','MACD','EMA 20/50','Bollinger','Price Action')))
print(len(d['candles']))
for c in d['candles']:
    print(*(c[k] for k in ('open','high','low','close')))
