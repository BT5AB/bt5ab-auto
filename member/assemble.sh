set -eu
cd "$(dirname "$0")"
{
 sed '/export async function publicMarket/,$d;s/^export //' ../deriv.js
 sed '1d;/import.meta.main/d;s/^export //' ../scanner.js
 echo 'const local=radar();'
 sed "s@const data=await .*@local.poll(); const data=local.status();@" ../radar.js
} > assets/app.js
