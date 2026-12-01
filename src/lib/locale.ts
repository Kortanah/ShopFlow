/**
 * Shared locale data: world countries with phone dial codes and world
 * currencies with symbols + decimal digits. Used by BOTH the client (country /
 * currency pickers, price formatting) and the server (validation, agent
 * replies) — so this module must stay framework-free (no "use client").
 *
 * Country data is stored as a compact "ISO2|Name|DialCode|DefaultCurrency"
 * table and parsed once at module load; flag emojis are derived from the ISO
 * code so no bitmap assets are needed.
 */

export type Country = { iso2: string; name: string; dial: string; currency: string };
export type Currency = { code: string; name: string; symbol: string; decimals: number };

const RAW_COUNTRIES = `
AD|Andorra|376|EUR
AE|United Arab Emirates|971|AED
AF|Afghanistan|93|AFN
AG|Antigua & Barbuda|1268|XCD
AI|Anguilla|1264|XCD
AL|Albania|355|ALL
AM|Armenia|374|AMD
AO|Angola|244|AOA
AR|Argentina|54|ARS
AT|Austria|43|EUR
AU|Australia|61|AUD
AW|Aruba|297|AWG
AZ|Azerbaijan|994|AZN
BA|Bosnia & Herzegovina|387|BAM
BB|Barbados|1246|BBD
BD|Bangladesh|880|BDT
BE|Belgium|32|EUR
BF|Burkina Faso|226|XOF
BG|Bulgaria|359|BGN
BH|Bahrain|973|BHD
BI|Burundi|257|BIF
BJ|Benin|229|XOF
BM|Bermuda|1441|BMD
BN|Brunei|673|BND
BO|Bolivia|591|BOB
BR|Brazil|55|BRL
BS|Bahamas|1242|BSD
BT|Bhutan|975|BTN
BW|Botswana|267|BWP
BY|Belarus|375|BYN
BZ|Belize|501|BZD
CA|Canada|1|CAD
CD|DR Congo|243|CDF
CF|Central African Republic|236|XAF
CG|Congo - Brazzaville|242|XAF
CH|Switzerland|41|CHF
CI|Côte d'Ivoire|225|XOF
CL|Chile|56|CLP
CM|Cameroon|237|XAF
CN|China|86|CNY
CO|Colombia|57|COP
CR|Costa Rica|506|CRC
CU|Cuba|53|CUP
CV|Cape Verde|238|CVE
CW|Curaçao|599|ANG
CY|Cyprus|357|EUR
CZ|Czechia|420|CZK
DE|Germany|49|EUR
DJ|Djibouti|253|DJF
DK|Denmark|45|DKK
DM|Dominica|1767|XCD
DO|Dominican Republic|1809|DOP
DZ|Algeria|213|DZD
EC|Ecuador|593|USD
EE|Estonia|372|EUR
EG|Egypt|20|EGP
ER|Eritrea|291|ERN
ES|Spain|34|EUR
ET|Ethiopia|251|ETB
FI|Finland|358|EUR
FJ|Fiji|679|FJD
FM|Micronesia|691|USD
FO|Faroe Islands|298|DKK
FR|France|33|EUR
GA|Gabon|241|XAF
GB|United Kingdom|44|GBP
GD|Grenada|1473|XCD
GE|Georgia|995|GEL
GF|French Guiana|594|EUR
GG|Guernsey|44|GBP
GH|Ghana|233|GHS
GI|Gibraltar|350|GIP
GL|Greenland|299|DKK
GM|Gambia|220|GMD
GN|Guinea|224|GNF
GP|Guadeloupe|590|EUR
GQ|Equatorial Guinea|240|XAF
GR|Greece|30|EUR
GT|Guatemala|502|GTQ
GU|Guam|1671|USD
GW|Guinea-Bissau|245|XOF
GY|Guyana|592|GYD
HK|Hong Kong|852|HKD
HN|Honduras|504|HNL
HR|Croatia|385|EUR
HT|Haiti|509|HTG
HU|Hungary|36|HUF
ID|Indonesia|62|IDR
IE|Ireland|353|EUR
IL|Israel|972|ILS
IM|Isle of Man|44|GBP
IN|India|91|INR
IQ|Iraq|964|IQD
IR|Iran|98|IRR
IS|Iceland|354|ISK
IT|Italy|39|EUR
JE|Jersey|44|GBP
JM|Jamaica|1876|JMD
JO|Jordan|962|JOD
JP|Japan|81|JPY
KE|Kenya|254|KES
KG|Kyrgyzstan|996|KGS
KH|Cambodia|855|KHR
KI|Kiribati|686|AUD
KM|Comoros|269|KMF
KN|St Kitts & Nevis|1869|XCD
KP|North Korea|850|KPW
KR|South Korea|82|KRW
KW|Kuwait|965|KWD
KY|Cayman Islands|1345|KYD
KZ|Kazakhstan|7|KZT
LA|Laos|856|LAK
LB|Lebanon|961|LBP
LC|St Lucia|1758|XCD
LI|Liechtenstein|423|CHF
LK|Sri Lanka|94|LKR
LR|Liberia|231|LRD
LS|Lesotho|266|LSL
LT|Lithuania|370|EUR
LU|Luxembourg|352|EUR
LV|Latvia|371|EUR
LY|Libya|218|LYD
MA|Morocco|212|MAD
MC|Monaco|377|EUR
MD|Moldova|373|MDL
ME|Montenegro|382|EUR
MG|Madagascar|261|MGA
MK|North Macedonia|389|MKD
ML|Mali|223|XOF
MM|Myanmar|95|MMK
MN|Mongolia|976|MNT
MO|Macau|853|MOP
MQ|Martinique|596|EUR
MR|Mauritania|222|MRU
MS|Montserrat|1664|XCD
MT|Malta|356|EUR
MU|Mauritius|230|MUR
MV|Maldives|960|MVR
MW|Malawi|265|MWK
MX|Mexico|52|MXN
MY|Malaysia|60|MYR
MZ|Mozambique|258|MZN
NA|Namibia|264|NAD
NC|New Caledonia|687|XPF
NE|Niger|227|XOF
NG|Nigeria|234|NGN
NI|Nicaragua|505|NIO
NL|Netherlands|31|EUR
NO|Norway|47|NOK
NP|Nepal|977|NPR
NZ|New Zealand|64|NZD
OM|Oman|968|OMR
PA|Panama|507|USD
PE|Peru|51|PEN
PF|French Polynesia|689|XPF
PG|Papua New Guinea|675|PGK
PH|Philippines|63|PHP
PK|Pakistan|92|PKR
PL|Poland|48|PLN
PR|Puerto Rico|1787|USD
PS|Palestine|970|ILS
PT|Portugal|351|EUR
PW|Palau|680|USD
PY|Paraguay|595|PYG
QA|Qatar|974|QAR
RE|Réunion|262|EUR
RO|Romania|40|RON
RS|Serbia|381|RSD
RU|Russia|7|RUB
RW|Rwanda|250|RWF
SA|Saudi Arabia|966|SAR
SB|Solomon Islands|677|SBD
SC|Seychelles|248|SCR
SD|Sudan|249|SDG
SE|Sweden|46|SEK
SG|Singapore|65|SGD
SI|Slovenia|386|EUR
SK|Slovakia|421|EUR
SL|Sierra Leone|232|SLE
SM|San Marino|378|EUR
SN|Senegal|221|XOF
SO|Somalia|252|SOS
SR|Suriname|597|SRD
SS|South Sudan|211|SSP
SV|El Salvador|503|USD
SX|Sint Maarten|1721|ANG
SY|Syria|963|SYP
SZ|Eswatini|268|SZL
TC|Turks & Caicos Islands|1649|USD
TD|Chad|235|XAF
TG|Togo|228|XOF
TH|Thailand|66|THB
TJ|Tajikistan|992|TJS
TL|Timor-Leste|670|USD
TM|Turkmenistan|993|TMT
TN|Tunisia|216|TND
TO|Tonga|676|TOP
TR|Türkiye|90|TRY
TT|Trinidad & Tobago|1868|TTD
TW|Taiwan|886|TWD
TZ|Tanzania|255|TZS
UA|Ukraine|380|UAH
UG|Uganda|256|UGX
US|United States|1|USD
UY|Uruguay|598|UYU
UZ|Uzbekistan|998|UZS
VC|St Vincent & Grenadines|1784|XCD
VE|Venezuela|58|VES
VG|British Virgin Islands|1284|USD
VI|US Virgin Islands|1340|USD
VN|Vietnam|84|VND
VU|Vanuatu|678|VUV
WS|Samoa|685|WST
XK|Kosovo|383|EUR
YE|Yemen|967|YER
ZA|South Africa|27|ZAR
ZM|Zambia|260|ZMW
ZW|Zimbabwe|263|USD
`;

const RAW_CURRENCIES = `
AED|UAE dirham|AED|2
AFN|Afghan afghani|Af|2
ALL|Albanian lek|L|2
AMD|Armenian dram|AMD|2
ANG|Netherlands Antillean guilder|NAf|2
AOA|Angolan kwanza|Kz|2
ARS|Argentine peso|AR$|2
AUD|Australian dollar|A$|2
AWG|Aruban florin|Afl|2
AZN|Azerbaijani manat|₼|2
BAM|Bosnia-Herzegovina convertible mark|KM|2
BBD|Barbadian dollar|Bds$|2
BDT|Bangladeshi taka|৳|2
BGN|Bulgarian lev|лв|2
BHD|Bahraini dinar|BD|3
BIF|Burundian franc|FBu|0
BMD|Bermudian dollar|BD$|2
BND|Brunei dollar|B$|2
BOB|Bolivian boliviano|Bs|2
BRL|Brazilian real|R$|2
BSD|Bahamian dollar|B$|2
BTN|Bhutanese ngultrum|Nu.|2
BWP|Botswana pula|P|2
BYN|Belarusian ruble|Br|2
BZD|Belize dollar|BZ$|2
CAD|Canadian dollar|C$|2
CDF|Congolese franc|FC|2
CHF|Swiss franc|CHF|2
CLP|Chilean peso|$|0
CNY|Chinese yuan|¥|2
COP|Colombian peso|COL$|2
CRC|Costa Rican colón|₡|2
CUP|Cuban peso|CUP|2
CVE|Cape Verdean escudo|CVE|2
CZK|Czech koruna|Kč|2
DJF|Djiboutian franc|Fdj|0
DKK|Danish krone|kr|2
DOP|Dominican peso|RD$|2
DZD|Algerian dinar|DA|2
EGP|Egyptian pound|E£|2
ERN|Eritrean nakfa|Nfk|2
ETB|Ethiopian birr|Br|2
EUR|Euro|€|2
FJD|Fijian dollar|FJ$|2
FKP|Falkland Islands pound|£|2
GBP|British pound|£|2
GEL|Georgian lari|GEL|2
GHS|Ghanaian cedi|GH₵|2
GIP|Gibraltar pound|£|2
GMD|Gambian dalasi|D|2
GNF|Guinean franc|FG|0
GTQ|Guatemalan quetzal|Q|2
GYD|Guyanese dollar|G$|2
HKD|Hong Kong dollar|HK$|2
HNL|Honduran lempira|L|2
HRK|Croatian kuna|kn|2
HTG|Haitian gourde|G|2
HUF|Hungarian forint|Ft|2
IDR|Indonesian rupiah|Rp|2
ILS|Israeli new shekel|₪|2
INR|Indian rupee|₹|2
IQD|Iraqi dinar|IQD|3
IRR|Iranian rial|IRR|0
ISK|Icelandic króna|kr|0
JMD|Jamaican dollar|J$|2
JOD|Jordanian dinar|JD|3
JPY|Japanese yen|¥|0
KES|Kenyan shilling|KSh|2
KGS|Kyrgyzstani som|KGS|2
KHR|Cambodian riel|KHR|2
KMF|Comorian franc|CF|0
KPW|North Korean won|₩|0
KRW|South Korean won|₩|0
KWD|Kuwaiti dinar|KD|3
KYD|Cayman Islands dollar|CI$|2
KZT|Kazakhstani tenge|₸|2
LAK|Lao kip|LAK|2
LBP|Lebanese pound|LL|2
LSL|Lesotho loti|L|2
LYD|Libyan dinar|LD|3
MAD|Moroccan dirham|DH|2
MDL|Moldovan leu|L|2
MGA|Malagasy ariary|Ar|2
MKD|Macedonian denar|ден|2
MMK|Myanmar kyat|K|2
MNT|Mongolian tögrög|₮|2
MOP|Macanese pataca|MOP|2
MRU|Mauritanian ouguiya|UM|2
MUR|Mauritian rupee|Rs|2
MVR|Maldivian rufiyaa|Rf|2
MWK|Malawian kwacha|MK|2
MXN|Mexican peso|MX$|2
MYR|Malaysian ringgit|RM|2
MZN|Mozambican metical|MT|2
NAD|Namibian dollar|N$|2
NGN|Nigerian naira|₦|2
NIO|Nicaraguan córdoba|C$|2
NOK|Norwegian krone|kr|2
NPR|Nepalese rupee|Rs|2
NZD|New Zealand dollar|NZ$|2
OMR|Omani rial|OMR|3
PAB|Panamanian balboa|B/.|2
PEN|Peruvian sol|S/|2
PGK|Papua New Guinean kina|K|2
PHP|Philippine peso|₱|2
PKR|Pakistani rupee|₨|2
PLN|Polish złoty|zł|2
PYG|Paraguayan guaraní|Gs|0
QAR|Qatari riyal|QR|2
RON|Romanian leu|lei|2
RSD|Serbian dinar|din|2
RUB|Russian ruble|₽|2
RWF|Rwandan franc|FRw|0
SAR|Saudi riyal|SAR|2
SBD|Solomon Islands dollar|SI$|2
SCR|Seychellois rupee|SR|2
SDG|Sudanese pound|SDG|2
SEK|Swedish krona|kr|2
SGD|Singapore dollar|S$|2
SHP|St Helena pound|£|2
SLE|Sierra Leonean leone|Le|2
SOS|Somali shilling|Sh.So.|2
SRD|Surinamese dollar|SRD|2
SSP|South Sudanese pound|SSP|2
STN|São Tomé & Príncipe dobra|Db|2
SYP|Syrian pound|SY£|2
SZL|Eswatini lilangeni|E|2
THB|Thai baht|฿|2
TJS|Tajikistani somoni|TJS|2
TMT|Turkmenistani manat|TMT|2
TND|Tunisian dinar|DT|3
TOP|Tongan paʻanga|T$|2
TRY|Turkish lira|₺|2
TTD|Trinidad & Tobago dollar|TT$|2
TWD|New Taiwan dollar|NT$|2
TZS|Tanzanian shilling|TSh|2
UAH|Ukrainian hryvnia|₴|2
UGX|Ugandan shilling|USh|0
USD|US dollar|$|2
UYU|Uruguayan peso|$U|2
UZS|Uzbekistani som|UZS|2
VES|Venezuelan bolívar|Bs.|2
VND|Vietnamese dong|₫|0
VUV|Vanuatu vatu|VT|0
WST|Samoan tala|WS$|2
XAF|Central African CFA franc|FCFA|0
XCD|East Caribbean dollar|EC$|2
XOF|West African CFA franc|CFA|0
XPF|CFP franc|₣|0
YER|Yemeni rial|YR|2
ZAR|South African rand|R|2
ZMW|Zambian kwacha|ZK|2
`;

function parseCountries(): Country[] {
  return RAW_COUNTRIES.trim()
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [iso2, name, dial, currency] = line.split("|");
      return { iso2, name, dial, currency };
    });
}

function parseCurrencies(): Currency[] {
  return RAW_CURRENCIES.trim()
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [code, name, symbol, decimals] = line.split("|");
      return { code, name, symbol, decimals: Number(decimals) || 0 };
    });
}

export const COUNTRIES: Country[] = parseCountries();
export const CURRENCIES: Currency[] = parseCurrencies();

const COUNTRY_MAP = new Map(COUNTRIES.map((c) => [c.iso2, c]));
const CURRENCY_MAP = new Map(CURRENCIES.map((c) => [c.code, c]));

/** Countries shown at the top of the picker before the full alphabetical list. */
export const POPULAR_COUNTRY_CODES = ["US", "GB", "CA", "NG", "GH", "KE", "ZA", "IN", "AE", "PH", "DE", "FR", "BR", "AU", "SG"];

/** Currencies shown at the top of the picker before the full alphabetical list. */
export const POPULAR_CURRENCY_CODES = ["USD", "EUR", "GBP", "GHS", "NGN", "KES", "ZAR", "INR", "AED", "CAD", "PHP", "CNY"];

export function countryByIso(iso2: string | null | undefined): Country | null {
  if (!iso2) return null;
  return COUNTRY_MAP.get(iso2.toUpperCase()) ?? null;
}

export function currencyByCode(code: string | null | undefined): Currency | null {
  if (!code) return null;
  return CURRENCY_MAP.get(code.toUpperCase()) ?? null;
}

export function isKnownCurrency(code: string): boolean {
  return CURRENCY_MAP.has(code.toUpperCase());
}

export function isKnownCountry(iso2: string): boolean {
  return COUNTRY_MAP.has(iso2.toUpperCase());
}

export function currencyForCountry(iso2: string | null | undefined): string {
  return countryByIso(iso2)?.currency ?? "USD";
}

/** 🇬🇭-style flag derived from the ISO code — no assets needed. */
export function flagEmoji(iso2: string): string {
  const cc = iso2.toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return "🌐";
  return String.fromCodePoint(...[...cc].map((ch) => 127397 + ch.charCodeAt(0)));
}

/** The display form used wherever a country is named: "🇬🇭 Ghana" — flag + name, no dial code. */
export function countryLabel(c: Country): string {
  return `${flagEmoji(c.iso2)} ${c.name}`;
}

/**
 * Guess the country from a stored international phone number by matching the
 * longest dial prefix ("+1246…" must match Barbados, not "+1"). Returns null
 * when the number doesn't start with a known dial code.
 */
export function countryFromPhone(phone: string): Country | null {
  const digits = phone.replace(/[^0-9]/g, "");
  if (!phone.trim().startsWith("+")) return null;
  let best: Country | null = null;
  for (const c of COUNTRIES) {
    if (digits.startsWith(c.dial) && (!best || c.dial.length > best.dial.length)) best = c;
  }
  return best;
}

function groupDigits(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Format an amount in the given currency with the right symbol and decimal
 * digits ("GH₵1,250.00", "¥2,000", "KSh 350.50"). Unknown codes fall back to
 * "CODE " prefixed, 2 decimals.
 */
export function formatMoney(n: number, currency = "USD"): string {
  const c = currencyByCode(currency);
  const decimals = c?.decimals ?? 2;
  const symbol = c?.symbol ?? `${String(currency).toUpperCase()} `;
  const neg = n < 0;
  const [int, frac] = Math.abs(n).toFixed(decimals).split(".");
  const body = frac ? `${groupDigits(int)}.${frac}` : groupDigits(int);
  return `${neg ? "-" : ""}${symbol}${body}`;
}
