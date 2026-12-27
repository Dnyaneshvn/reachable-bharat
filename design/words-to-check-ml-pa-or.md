# Malayalam, Punjabi and Odia: words a native speaker should check

Written for backend-13 (27 Dec 2026) by the backend builder, with no native speaker. Every line below is fixed text in
`apps/agent/reachable/`, copied out of the code by a script, so it is exactly what is said or shown. `{item}`, `{n}`,
`{shop}` and the like are filled in at run time.

**What to look for:** wrong or stiff words; the wrong level of politeness for a shopkeeper; anything a shop counter would
not say. **Listen to them too:** three searches are kept with their sound in `fixtures/runs/candidates/` (`anywhere-kochi-ml`,
`anywhere-ludhiana-pa`, `anywhere-bhubaneswar-od`), and only Bulbul and Saaras have heard these lines so far.

Most worth checking first:
- **The first sentence of every call** (`_DISCLOSURE`), in all three. It must say plainly that this is an AI, calling for a customer.
- **Punjabi uses the feminine "ਬੋਲ ਰਹੀ ਹਾਂ"**, to match the agent's Hindi and Marathi lines, which are feminine too; the voice
  is the same (`ritu_hi_customer`). Check that it sounds right with that voice. Malayalam and Odia verbs here are not gendered.
- **Numbers in words** (`in_words`): all 1 to 9,999 are built from the tables in `call/rupees.py`. Malayalam joins its words
  ("ആയിരത്തി മുന്നൂറ്റി അമ്പത്"), Punjabi and Odia don't ("ਇੱਕ ਹਜ਼ਾਰ ਤਿੰਨ ਸੌ ਪੰਜਾਹ", "ଏକ ହଜାର ତିନି ଶହ ପଚାଶ"). Bulbul said
  1,350, 2,650 and 4,200 and Saaras heard all 9 right, but nobody has checked the other numbers. The Punjabi and Odia 1 to 99
  are a list of 99 words each.
- **The "say again" and "don't keep it" lines of the simulated shop**, which come up in every demo.
- **The rupee word**: the Odia lines use ଟଙ୍କା (tanka), not a word like ରୁପି; check that is what a shop counter says.

## Malayalam (`ml-IN`)

| Meaning | Line | In |
|---|---|---|
| First sentence of every call: hello, I'm Reachable's AI assistant, calling for a customer | നമസ്കാരം, ഞാൻ റീച്ചബിളിന്റെ AI അസിസ്റ്റന്റാണ്, ഒരു കസ്റ്റമർക്ക് വേണ്ടി വിളിക്കുകയാണ്. | `call/prompt.py _DISCLOSURE` |
| When asked who is calling | ഞാൻ റീച്ചബിളിന്റെ AI അസിസ്റ്റന്റാണ്, ഒരു കസ്റ്റമർക്ക് വേണ്ടി വിളിക്കുകയാണ്. | `call/prompt.py _WHO` |
| After the line dropped: sorry, the line was cut | ക്ഷമിക്കണം, ലൈൻ കട്ടായി. | `call/prompt.py _SORRY` |
| Do you have {item}? | നിങ്ങളുടെ അടുത്ത് {item} ഉണ്ടോ? | `call/prompt.py _ASK` |
| Hello, can you hear me? | ഹലോ, കേൾക്കാമോ? | `call/prompt.py _STILL_THERE` |
| OK, thank you! | ശരി, നന്ദി! | `call/prompt.py _THANKS` |
| ₹{n}, is that right? (the agent reads the price back) | ₹{n}, ശരിയല്ലേ? | `call/rupees.py _SAY_BACK` |
| The word for rupees | രൂപ | `call/rupees.py RUPEES` |
| 1,350 in words | ആയിരത്തി മുന്നൂറ്റി അമ്പത് | `call/rupees.py in_words` |
| 2,650 in words | രണ്ടായിരത്തി അറുനൂറ്റി അമ്പത് | `call/rupees.py in_words` |
| 4,200 in words | നാലായിരത്തി ഇരുനൂറ് | `call/rupees.py in_words` |
| 99 in words | തൊണ്ണൂറ്റി ഒൻപത് | `call/rupees.py in_words` |
| 1,000 in words | ആയിരം | `call/rupees.py in_words` |
| 2,500 in words | രണ്ടായിരത്തി അഞ്ഞൂറ് | `call/rupees.py in_words` |
| 9,999 in words | ഒൻപതിനായിരത്തി തൊള്ളായിരത്തി തൊണ്ണൂറ്റി ഒൻപത് | `call/rupees.py in_words` |
| 0 to 9 as heard (local word, then the English one) | പൂജ്യം സീറോ / ഒന്ന് വൺ / രണ്ട് ടൂ / മൂന്ന് ത്രീ / നാല് ഫോർ / അഞ്ച് ഫൈവ് / ആറ് സിക്സ് / ഏഴ് സെവൻ / എട്ട് എയ്റ്റ് / ഒൻപത് ഒമ്പത് നൈൻ | `call/numbers.py DIGIT_WORDS` |
| Words nobody ends a sentence on (but, and, because, if...) | പക്ഷേ പക്ഷെ എന്നാൽ കാരണം അല്ലെങ്കിൽ pakshe ennal karanam | `call/pause.py _GO_ON` |
| your shop | നിങ്ങളുടെ കട | `call/worker.py _YOUR_SHOP` |
| Which of these should I look for? | ഇതിൽ ഏതാണ് തിരയേണ്ടത്? | `api/app.py _WHICH_ONE` |
| Which item should I look for? For example, a 5 litre pressure cooker. | ഏത് സാധനമാണ് തിരയേണ്ടത്? ഉദാഹരണത്തിന്, അഞ്ച് ലിറ്റർ പ്രഷർ കുക്കർ. | `api/app.py _WHAT_ITEM` |
| Demo item: double bed mosquito net / with a zip, opens | ഡബിൾ ബെഡ് കൊതുകുവല / സിപ്പ് ഉള്ളത്, തുറക്കാവുന്നത് | `brief.py _DEMO` |
| Any will do | ഏതായാലും മതി | `search/clarify.py _ANY_SIZE` |
| Up to what price at most? / up to ₹{n} / any price | പരമാവധി എത്ര വില വരെ നോക്കാം? / ₹{n} വരെ / ഏത് വിലയും മതി | `search/clarify.py _PRICE` |
| By when do you need it? / today / by tomorrow / this week | എപ്പോഴേക്ക് വേണം? / ഇന്ന് തന്നെ / നാളെക്കുള്ളിൽ / ഈ ആഴ്ച | `search/clarify.py _DATE` |
| Needed today / by tomorrow / this week (told to the agent) | ഇന്ന് തന്നെ വേണം / നാളെക്കുള്ളിൽ വേണം / ഈ ആഴ്ച വേണം | `search/loop.py _NEEDED_BY` |
| Called {called} shops, not found yet | ഇതുവരെ {called} കടകളിൽ വിളിച്ചു, പക്ഷേ നിങ്ങൾക്ക് വേണ്ടത് ഇനിയും കിട്ടിയില്ല. | `search/words.py _PROPOSAL tried` |
| Called one shop, not found yet | ഇതുവരെ ഒരു കടയിൽ വിളിച്ചു, പക്ഷേ നിങ്ങൾക്ക് വേണ്ടത് ഇനിയും കിട്ടിയില്ല. | `search/words.py _PROPOSAL tried_one` |
| No shop to call within your distance | നിങ്ങൾ പറഞ്ഞ ദൂരത്തിനുള്ളിൽ വിളിക്കാൻ പറ്റിയ കടയില്ല. | `search/words.py _PROPOSAL none` |
| {silent} shops didn't pick up | {silent} കടകളിൽ ഫോൺ എടുത്തില്ല. | `search/words.py _PROPOSAL silent` |
| One shop didn't pick up | ഒരു കടയിൽ ഫോൺ എടുത്തില്ല. | `search/words.py _PROPOSAL silent_one` |
| {town} is about {km} km by road. Shall I call {n} more there? | {town} റോഡ് വഴി ഏകദേശം {km} കിലോമീറ്റർ ദൂരെയാണ്. അവിടെ {n} കടകളിൽ കൂടി വിളിക്കട്ടെ? | `search/words.py _PROPOSAL ask` |
| ... Shall I call one more there? | {town} റോഡ് വഴി ഏകദേശം {km} കിലോമീറ്റർ ദൂരെയാണ്. അവിടെ ഒരു കടയിൽ കൂടി വിളിക്കട്ടെ? | `search/words.py _PROPOSAL ask_one` |
| {shop} has it, ₹{price}, {km} km away | {shop}-ൽ ഉണ്ട്, വില ₹{price}, {km} കിലോമീറ്റർ ദൂരെ. | `search/words.py _SUMMARY has` |
| {shop} has it, {km} km away. Price not confirmed | {shop}-ൽ ഉണ്ട്, {km} കിലോമീറ്റർ ദൂരെ. വില ഉറപ്പായിട്ടില്ല. | `search/words.py _SUMMARY unconfirmed` |
| {shop} has it, but ₹{price}, over your limit | {shop}-ൽ ഉണ്ട്, പക്ഷേ വില ₹{price}, അതായത് നിങ്ങളുടെ പരിധിയേക്കാൾ കൂടുതൽ. | `search/words.py _SUMMARY over` |
| None of the shops that picked up has it | ഫോൺ എടുത്ത കടകളിൽ നിങ്ങൾക്ക് വേണ്ടത് ഇല്ല. | `search/words.py _SUMMARY none` |
| {shops}: didn't pick up, so we don't know if they have it | {shops}: ഫോൺ എടുത്തില്ല, അതുകൊണ്ട് അവരുടെ അടുത്ത് ഉണ്ടോ എന്ന് അറിയില്ല. | `search/words.py _SUMMARY silent` |
| As you said, didn't look further | നിങ്ങൾ പറഞ്ഞതുപോലെ കൂടുതൽ തിരഞ്ഞില്ല. | `search/words.py _SUMMARY declined` |
| about (a distance) | ഏകദേശം | `search/words.py ABOUT` |
| Simulated shop: what did you say? Say again | എന്താ പറഞ്ഞത്? ഒന്നൂടെ പറയാമോ? | `demo_town/mind.py _SAY_AGAIN` |
| Simulated shop: no, we don't keep that | ഇല്ല, അത് ഇവിടെ വെക്കാറില്ല. | `demo_town/mind.py _DONT_KEEP` |
| Simulated shop: yes, we have {name}. {price} rupees | ഉണ്ട്, {name} ഉണ്ട്. {price} രൂപ. | `demo_town/mind.py _HAVE` |
| Simulated shop, if asked: no, I'm not a real person, this is a demo shop, I'm a computer | ഇല്ല, ഞാൻ ശരിക്കുള്ള ആളല്ല. ഇതൊരു ഡെമോ കടയാണ്, ഞാൻ computer ആണ്. | `demo_town/mind.py _SIMULATED` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | കുട ഉണ്ടോ? → ഇല്ല, കുട വെക്കാറില്ല. | `demo_town/mind.py _EXAMPLES` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | ആരുടെ അടുത്ത് കിട്ടും? → അറിയില്ല. | `demo_town/mind.py _EXAMPLES` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | വില എത്രയാ? → 350 രൂപ. | `demo_town/mind.py _EXAMPLES` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | 350 രൂപ, ശരിയല്ലേ? → അതെ, ശരി. | `demo_town/mind.py _EXAMPLES` |

## Punjabi (`pa-IN`)

| Meaning | Line | In |
|---|---|---|
| First sentence of every call: hello, I'm Reachable's AI assistant, calling for a customer | ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਮੈਂ ਰੀਚੇਬਲ ਦੀ AI ਅਸਿਸਟੈਂਟ ਬੋਲ ਰਹੀ ਹਾਂ, ਇੱਕ ਗਾਹਕ ਲਈ ਫ਼ੋਨ ਕੀਤਾ ਹੈ। | `call/prompt.py _DISCLOSURE` |
| When asked who is calling | ਮੈਂ ਰੀਚੇਬਲ ਦੀ AI ਅਸਿਸਟੈਂਟ ਹਾਂ, ਇੱਕ ਗਾਹਕ ਲਈ ਫ਼ੋਨ ਕੀਤਾ ਹੈ। | `call/prompt.py _WHO` |
| After the line dropped: sorry, the line was cut | ਮਾਫ਼ ਕਰਨਾ, ਲਾਈਨ ਕੱਟ ਗਈ ਸੀ। | `call/prompt.py _SORRY` |
| Do you have {item}? | ਕੀ ਤੁਹਾਡੇ ਕੋਲ {item} ਹੈ? | `call/prompt.py _ASK` |
| Hello, can you hear me? | ਹੈਲੋ, ਆਵਾਜ਼ ਆ ਰਹੀ ਹੈ? | `call/prompt.py _STILL_THERE` |
| OK, thank you! | ਠੀਕ ਹੈ, ਧੰਨਵਾਦ! | `call/prompt.py _THANKS` |
| ₹{n}, is that right? (the agent reads the price back) | ₹{n}, ਠੀਕ ਹੈ ਨਾ? | `call/rupees.py _SAY_BACK` |
| The word for rupees | ਰੁਪਏ | `call/rupees.py RUPEES` |
| 1,350 in words | ਇੱਕ ਹਜ਼ਾਰ ਤਿੰਨ ਸੌ ਪੰਜਾਹ | `call/rupees.py in_words` |
| 2,650 in words | ਦੋ ਹਜ਼ਾਰ ਛੇ ਸੌ ਪੰਜਾਹ | `call/rupees.py in_words` |
| 4,200 in words | ਚਾਰ ਹਜ਼ਾਰ ਦੋ ਸੌ | `call/rupees.py in_words` |
| 99 in words | ਨੜਿਨਵੇਂ | `call/rupees.py in_words` |
| 1,000 in words | ਇੱਕ ਹਜ਼ਾਰ | `call/rupees.py in_words` |
| 2,500 in words | ਦੋ ਹਜ਼ਾਰ ਪੰਜ ਸੌ | `call/rupees.py in_words` |
| 9,999 in words | ਨੌਂ ਹਜ਼ਾਰ ਨੌਂ ਸੌ ਨੜਿਨਵੇਂ | `call/rupees.py in_words` |
| 0 to 9 as heard (local word, then the English one) | ਸਿਫ਼ਰ ਜ਼ੀਰੋ ਜੀਰੋ / ਇੱਕ ਵਨ / ਦੋ ਟੂ / ਤਿੰਨ ਥ੍ਰੀ / ਚਾਰ ਫੋਰ / ਪੰਜ ਫਾਈਵ / ਛੇ ਸਿਕਸ / ਸੱਤ ਸੈਵਨ / ਅੱਠ ਏਟ / ਨੌਂ ਨੌ ਨਾਈਨ | `call/numbers.py DIGIT_WORDS` |
| Words nobody ends a sentence on (but, and, because, if...) | ਪਰ ਲੇਕਿਨ ਅਤੇ ਕਿਉਂਕਿ ਜੇ ਮਤਲਬ par lekin ate kyunki matlab | `call/pause.py _GO_ON` |
| your shop | ਤੁਹਾਡੀ ਦੁਕਾਨ | `call/worker.py _YOUR_SHOP` |
| Which of these should I look for? | ਇਹਨਾਂ ਵਿੱਚੋਂ ਕਿਹੜੀ ਚੀਜ਼ ਲੱਭਾਂ? | `api/app.py _WHICH_ONE` |
| Which item should I look for? For example, a 5 litre pressure cooker. | ਕਿਹੜੀ ਚੀਜ਼ ਲੱਭਣੀ ਹੈ? ਜਿਵੇਂ, ਪੰਜ ਲੀਟਰ ਦਾ ਪ੍ਰੈਸ਼ਰ ਕੁੱਕਰ। | `api/app.py _WHAT_ITEM` |
| Demo item: double bed mosquito net / with a zip, opens | ਡਬਲ ਬੈੱਡ ਦੀ ਮੱਛਰਦਾਨੀ / ਚੇਨ ਵਾਲੀ, ਖੁੱਲ੍ਹਣ ਵਾਲੀ | `brief.py _DEMO` |
| Any will do | ਕੋਈ ਵੀ ਚੱਲੇਗਾ | `search/clarify.py _ANY_SIZE` |
| Up to what price at most? / up to ₹{n} / any price | ਵੱਧ ਤੋਂ ਵੱਧ ਕਿੰਨੀ ਕੀਮਤ ਤੱਕ ਚੱਲੇਗਾ? / ₹{n} ਤੱਕ / ਕੋਈ ਵੀ ਕੀਮਤ | `search/clarify.py _PRICE` |
| By when do you need it? / today / by tomorrow / this week | ਕਦੋਂ ਤੱਕ ਚਾਹੀਦਾ ਹੈ? / ਅੱਜ ਹੀ / ਕੱਲ੍ਹ ਤੱਕ / ਇਸੇ ਹਫ਼ਤੇ | `search/clarify.py _DATE` |
| Needed today / by tomorrow / this week (told to the agent) | ਅੱਜ ਹੀ ਚਾਹੀਦਾ / ਕੱਲ੍ਹ ਤੱਕ ਚਾਹੀਦਾ / ਇਸੇ ਹਫ਼ਤੇ ਚਾਹੀਦਾ | `search/loop.py _NEEDED_BY` |
| Called {called} shops, not found yet | ਹੁਣ ਤੱਕ {called} ਦੁਕਾਨਾਂ ਨੂੰ ਫ਼ੋਨ ਕੀਤਾ, ਪਰ ਤੁਹਾਨੂੰ ਜੋ ਚਾਹੀਦਾ ਹੈ ਉਹ ਅਜੇ ਨਹੀਂ ਮਿਲਿਆ। | `search/words.py _PROPOSAL tried` |
| Called one shop, not found yet | ਹੁਣ ਤੱਕ ਇੱਕ ਦੁਕਾਨ ਨੂੰ ਫ਼ੋਨ ਕੀਤਾ, ਪਰ ਤੁਹਾਨੂੰ ਜੋ ਚਾਹੀਦਾ ਹੈ ਉਹ ਅਜੇ ਨਹੀਂ ਮਿਲਿਆ। | `search/words.py _PROPOSAL tried_one` |
| No shop to call within your distance | ਤੁਹਾਡੀ ਦੱਸੀ ਦੂਰੀ ਵਿੱਚ ਫ਼ੋਨ ਕਰਨ ਵਾਲੀ ਕੋਈ ਦੁਕਾਨ ਨਹੀਂ ਹੈ। | `search/words.py _PROPOSAL none` |
| {silent} shops didn't pick up | {silent} ਦੁਕਾਨਾਂ ਨੇ ਫ਼ੋਨ ਨਹੀਂ ਚੁੱਕਿਆ। | `search/words.py _PROPOSAL silent` |
| One shop didn't pick up | ਇੱਕ ਦੁਕਾਨ ਨੇ ਫ਼ੋਨ ਨਹੀਂ ਚੁੱਕਿਆ। | `search/words.py _PROPOSAL silent_one` |
| {town} is about {km} km by road. Shall I call {n} more there? | {town} ਸੜਕ ਰਾਹੀਂ ਲਗਭਗ {km} ਕਿਲੋਮੀਟਰ ਦੂਰ ਹੈ। ਉੱਥੇ {n} ਹੋਰ ਫ਼ੋਨ ਕਰਾਂ? | `search/words.py _PROPOSAL ask` |
| ... Shall I call one more there? | {town} ਸੜਕ ਰਾਹੀਂ ਲਗਭਗ {km} ਕਿਲੋਮੀਟਰ ਦੂਰ ਹੈ। ਉੱਥੇ ਇੱਕ ਹੋਰ ਫ਼ੋਨ ਕਰਾਂ? | `search/words.py _PROPOSAL ask_one` |
| {shop} has it, ₹{price}, {km} km away | {shop} ਕੋਲ ਹੈ, ₹{price} ਵਿੱਚ, {km} ਕਿਲੋਮੀਟਰ ਦੂਰ। | `search/words.py _SUMMARY has` |
| {shop} has it, {km} km away. Price not confirmed | {shop} ਕੋਲ ਹੈ, {km} ਕਿਲੋਮੀਟਰ ਦੂਰ। ਕੀਮਤ ਪੱਕੀ ਨਹੀਂ ਹੋਈ। | `search/words.py _SUMMARY unconfirmed` |
| {shop} has it, but ₹{price}, over your limit | {shop} ਕੋਲ ਹੈ, ਪਰ ₹{price} ਵਿੱਚ, ਯਾਨੀ ਤੁਹਾਡੀ ਹੱਦ ਤੋਂ ਵੱਧ। | `search/words.py _SUMMARY over` |
| None of the shops that picked up has it | ਜਿਨ੍ਹਾਂ ਦੁਕਾਨਾਂ ਨੇ ਫ਼ੋਨ ਚੁੱਕਿਆ, ਉਹਨਾਂ ਕੋਲ ਤੁਹਾਨੂੰ ਜੋ ਚਾਹੀਦਾ ਹੈ ਉਹ ਨਹੀਂ ਹੈ। | `search/words.py _SUMMARY none` |
| {shops}: didn't pick up, so we don't know if they have it | {shops}: ਫ਼ੋਨ ਨਹੀਂ ਚੁੱਕਿਆ, ਇਸ ਲਈ ਪਤਾ ਨਹੀਂ ਲੱਗਾ ਕਿ ਉਹਨਾਂ ਕੋਲ ਹੈ ਜਾਂ ਨਹੀਂ। | `search/words.py _SUMMARY silent` |
| As you said, didn't look further | ਤੁਹਾਡੇ ਕਹਿਣ ਤੇ ਅੱਗੇ ਨਹੀਂ ਲੱਭਿਆ। | `search/words.py _SUMMARY declined` |
| about (a distance) | ਲਗਭਗ | `search/words.py ABOUT` |
| Simulated shop: what did you say? Say again | ਕੀ ਕਿਹਾ ਤੁਸੀਂ? ਫੇਰ ਦੱਸੋ। | `demo_town/mind.py _SAY_AGAIN` |
| Simulated shop: no, we don't keep that | ਨਹੀਂ ਜੀ, ਉਹ ਨਹੀਂ ਰੱਖਦੇ। | `demo_town/mind.py _DONT_KEEP` |
| Simulated shop: yes, we have {name}. {price} rupees | ਹਾਂ ਜੀ, {name} ਹੈ। {price} ਰੁਪਏ। | `demo_town/mind.py _HAVE` |
| Simulated shop, if asked: no, I'm not a real person, this is a demo shop, I'm a computer | ਨਹੀਂ ਜੀ, ਮੈਂ ਅਸਲੀ ਬੰਦਾ ਨਹੀਂ। ਇਹ ਡੈਮੋ ਵਾਲੀ ਦੁਕਾਨ ਹੈ, ਮੈਂ computer ਹਾਂ। | `demo_town/mind.py _SIMULATED` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | ਛਤਰੀ ਹੈ? → ਨਹੀਂ ਜੀ, ਛਤਰੀ ਨਹੀਂ ਰੱਖਦੇ। | `demo_town/mind.py _EXAMPLES` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | ਕਿਸ ਕੋਲ ਮਿਲੇਗੀ? → ਪਤਾ ਨਹੀਂ ਜੀ। | `demo_town/mind.py _EXAMPLES` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | ਕੀਮਤ ਕਿੰਨੀ ਹੈ? → 350 ਰੁਪਏ। | `demo_town/mind.py _EXAMPLES` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | 350 ਰੁਪਏ, ਠੀਕ? → ਹਾਂ ਜੀ, ਠੀਕ ਹੈ। | `demo_town/mind.py _EXAMPLES` |

## Odia (`od-IN`, `or` in a browser)

| Meaning | Line | In |
|---|---|---|
| First sentence of every call: hello, I'm Reachable's AI assistant, calling for a customer | ନମସ୍କାର, ମୁଁ ରିଚେବଲର AI ଆସିଷ୍ଟାଣ୍ଟ କହୁଛି, ଜଣେ ଗ୍ରାହକଙ୍କ ପାଇଁ ଫୋନ କରିଛି। | `call/prompt.py _DISCLOSURE` |
| When asked who is calling | ମୁଁ ରିଚେବଲର AI ଆସିଷ୍ଟାଣ୍ଟ, ଜଣେ ଗ୍ରାହକଙ୍କ ପାଇଁ ଫୋନ କରିଛି। | `call/prompt.py _WHO` |
| After the line dropped: sorry, the line was cut | କ୍ଷମା କରିବେ, ଲାଇନ କଟିଯାଇଥିଲା। | `call/prompt.py _SORRY` |
| Do you have {item}? | ଆପଣଙ୍କ ପାଖରେ {item} ଅଛି କି? | `call/prompt.py _ASK` |
| Hello, can you hear me? | ହେଲୋ, ଶୁଣିପାରୁଛନ୍ତି କି? | `call/prompt.py _STILL_THERE` |
| OK, thank you! | ଠିକ ଅଛି, ଧନ୍ୟବାଦ! | `call/prompt.py _THANKS` |
| ₹{n}, is that right? (the agent reads the price back) | ₹{n}, ଠିକ ତ? | `call/rupees.py _SAY_BACK` |
| The word for rupees | ଟଙ୍କା | `call/rupees.py RUPEES` |
| 1,350 in words | ଏକ ହଜାର ତିନି ଶହ ପଚାଶ | `call/rupees.py in_words` |
| 2,650 in words | ଦୁଇ ହଜାର ଛଅ ଶହ ପଚାଶ | `call/rupees.py in_words` |
| 4,200 in words | ଚାରି ହଜାର ଦୁଇ ଶହ | `call/rupees.py in_words` |
| 99 in words | ଅନେଶତ | `call/rupees.py in_words` |
| 1,000 in words | ଏକ ହଜାର | `call/rupees.py in_words` |
| 2,500 in words | ଦୁଇ ହଜାର ପାଞ୍ଚ ଶହ | `call/rupees.py in_words` |
| 9,999 in words | ନଅ ହଜାର ନଅ ଶହ ଅନେଶତ | `call/rupees.py in_words` |
| 0 to 9 as heard (local word, then the English one) | ଶୂନ ଶୂନ୍ୟ ଜିରୋ / ଏକ ୱାନ / ଦୁଇ ଟୁ / ତିନି ଥ୍ରୀ / ଚାରି ଫୋର / ପାଞ୍ଚ ଫାଇଭ / ଛଅ ସିକ୍ସ / ସାତ ସେଭେନ / ଆଠ ଏଟ / ନଅ ନାଇନ | `call/numbers.py DIGIT_WORDS` |
| Words nobody ends a sentence on (but, and, because, if...) | କିନ୍ତୁ ଏବଂ କାରଣ ଯଦି ମାନେ kintu ebang karana jadi | `call/pause.py _GO_ON` |
| your shop | ଆପଣଙ୍କ ଦୋକାନ | `call/worker.py _YOUR_SHOP` |
| Which of these should I look for? | ଏଥିରୁ କେଉଁଟା ଖୋଜିବି? | `api/app.py _WHICH_ONE` |
| Which item should I look for? For example, a 5 litre pressure cooker. | କେଉଁ ଜିନିଷ ଖୋଜିବାକୁ ହେବ? ଯେମିତି, ପାଞ୍ଚ ଲିଟରର ପ୍ରେସର କୁକର। | `api/app.py _WHAT_ITEM` |
| Demo item: double bed mosquito net / with a zip, opens | ଡବଲ ବେଡ ମଶାରି / ଚେନ ଥିବା, ଖୋଲି ହେଉଥିବା | `brief.py _DEMO` |
| Any will do | ଯେକୌଣସି ଚଳିବ | `search/clarify.py _ANY_SIZE` |
| Up to what price at most? / up to ₹{n} / any price | ବେଶୀରେ ବେଶୀ କେତେ ଦାମ ପର୍ଯ୍ୟନ୍ତ ଚଳିବ? / ₹{n} ପର୍ଯ୍ୟନ୍ତ / ଯେକୌଣସି ଦାମ | `search/clarify.py _PRICE` |
| By when do you need it? / today / by tomorrow / this week | କେବେ ସୁଦ୍ଧା ଦରକାର? / ଆଜି ହିଁ / କାଲି ସୁଦ୍ଧା / ଏହି ସପ୍ତାହରେ | `search/clarify.py _DATE` |
| Needed today / by tomorrow / this week (told to the agent) | ଆଜି ହିଁ ଦରକାର / କାଲି ସୁଦ୍ଧା ଦରକାର / ଏହି ସପ୍ତାହରେ ଦରକାର | `search/loop.py _NEEDED_BY` |
| Called {called} shops, not found yet | ଏଯାଏଁ {called}ଟି ଦୋକାନକୁ ଫୋନ କଲି, କିନ୍ତୁ ଆପଣ ଯାହା ଚାହୁଁଛନ୍ତି ତାହା ଏଯାଏଁ ମିଳିନି। | `search/words.py _PROPOSAL tried` |
| Called one shop, not found yet | ଏଯାଏଁ ଗୋଟିଏ ଦୋକାନକୁ ଫୋନ କଲି, କିନ୍ତୁ ଆପଣ ଯାହା ଚାହୁଁଛନ୍ତି ତାହା ଏଯାଏଁ ମିଳିନି। | `search/words.py _PROPOSAL tried_one` |
| No shop to call within your distance | ଆପଣ କହିଥିବା ଦୂରତା ଭିତରେ ଫୋନ କରିବା ଭଳି ଦୋକାନ ନାହିଁ। | `search/words.py _PROPOSAL none` |
| {silent} shops didn't pick up | {silent}ଟି ଦୋକାନ ଫୋନ ଉଠାଇଲେ ନାହିଁ। | `search/words.py _PROPOSAL silent` |
| One shop didn't pick up | ଗୋଟିଏ ଦୋକାନ ଫୋନ ଉଠାଇଲା ନାହିଁ। | `search/words.py _PROPOSAL silent_one` |
| {town} is about {km} km by road. Shall I call {n} more there? | {town} ରାସ୍ତାରେ ପ୍ରାୟ {km} କିଲୋମିଟର ଦୂର। ସେଠାରେ ଆଉ {n}ଟି ଫୋନ କରିବି? | `search/words.py _PROPOSAL ask` |
| ... Shall I call one more there? | {town} ରାସ୍ତାରେ ପ୍ରାୟ {km} କିଲୋମିଟର ଦୂର। ସେଠାରେ ଆଉ ଗୋଟିଏ ଫୋନ କରିବି? | `search/words.py _PROPOSAL ask_one` |
| {shop} has it, ₹{price}, {km} km away | {shop}ରେ ଅଛି, ଦାମ ₹{price}, {km} କିଲୋମିଟର ଦୂରରେ। | `search/words.py _SUMMARY has` |
| {shop} has it, {km} km away. Price not confirmed | {shop}ରେ ଅଛି, {km} କିଲୋମିଟର ଦୂରରେ। ଦାମ ନିଶ୍ଚିତ ହୋଇନି। | `search/words.py _SUMMARY unconfirmed` |
| {shop} has it, but ₹{price}, over your limit | {shop}ରେ ଅଛି, କିନ୍ତୁ ଦାମ ₹{price}, ଅର୍ଥାତ୍ ଆପଣଙ୍କ ସୀମାଠାରୁ ବେଶୀ। | `search/words.py _SUMMARY over` |
| None of the shops that picked up has it | ଯେଉଁ ଦୋକାନ ଫୋନ ଉଠାଇଲେ, ସେମାନଙ୍କ ପାଖରେ ଆପଣ ଚାହୁଁଥିବା ଜିନିଷ ନାହିଁ। | `search/words.py _SUMMARY none` |
| {shops}: didn't pick up, so we don't know if they have it | {shops}: ଫୋନ ଉଠାଇଲେ ନାହିଁ, ତେଣୁ ସେମାନଙ୍କ ପାଖରେ ଅଛି କି ନାହିଁ ଜଣାପଡ଼ିଲା ନାହିଁ। | `search/words.py _SUMMARY silent` |
| As you said, didn't look further | ଆପଣଙ୍କ କଥା ଅନୁସାରେ ଆଉ ଖୋଜିଲି ନାହିଁ। | `search/words.py _SUMMARY declined` |
| about (a distance) | ପ୍ରାୟ | `search/words.py ABOUT` |
| Simulated shop: what did you say? Say again | କ'ଣ କହିଲେ? ଆଉ ଥରେ କୁହନ୍ତୁ। | `demo_town/mind.py _SAY_AGAIN` |
| Simulated shop: no, we don't keep that | ନା, ସେଇଟା ରଖୁନାହୁଁ। | `demo_town/mind.py _DONT_KEEP` |
| Simulated shop: yes, we have {name}. {price} rupees | ହଁ, {name} ଅଛି। {price} ଟଙ୍କା। | `demo_town/mind.py _HAVE` |
| Simulated shop, if asked: no, I'm not a real person, this is a demo shop, I'm a computer | ନା, ମୁଁ ପ୍ରକୃତ ମଣିଷ ନୁହେଁ। ଏଇଟା ଡେମୋ ଦୋକାନ, ମୁଁ computer। | `demo_town/mind.py _SIMULATED` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | ଛତା ଅଛି କି? → ନା, ଛତା ରଖୁନାହୁଁ। | `demo_town/mind.py _EXAMPLES` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | କାହା ପାଖରେ ମିଳିବ? → ଜାଣିନି। | `demo_town/mind.py _EXAMPLES` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | ଦାମ କେତେ? → 350 ଟଙ୍କା। | `demo_town/mind.py _EXAMPLES` |
| Example exchange for the simulated shop (umbrella; who has it; price; ₹350 right?) | 350 ଟଙ୍କା, ଠିକ ତ? → ହଁ, ଠିକ। | `demo_town/mind.py _EXAMPLES` |
