import urllib.request, json, time, os, shutil, sys

tasks = [
  {
    "project": "Amazone",
    "file_prefix": "amazon_documentary",
    "text": "Right now, somewhere near you, there is probably a cardboard box sitting on a doorstep. It is brown, slightly crushed at one corner, with a curved arrow printed on its side. You have seen thousands of them. You have never once wondered how one got there. But the real story of that box is far stranger than expected. Because nobody went looking for that box. The person who packed it never walked to a shelf. The driver who dropped it never saw a warehouse. And the product inside had started travelling toward you before you clicked buy.\n\nNow multiply that box. Amazon ships billions of packages every year, which means millions on an ordinary day. Imagine every household in a large city receiving a parcel before dinner, then doing it again tomorrow, and the day after, without a pause. It sounds impossible. Yet it happens, quietly, in buildings you will never enter. Nobody applauds. Nobody notices. The box simply appears.\n\nSo, how does that work? To see why, you have to start with the real question hiding underneath this question. Most people think shipping millions of packages is a problem of speed. Faster trucks, faster planes, faster drivers. It is not. It is a problem of finding. Somewhere in a building the size of several football pitches, there is one phone charger, one paperback, one pair of socks. A worker has seconds to locate it among millions of other things. Apply that logic to a normal warehouse and something strange happens. The system works perfectly for a hundred orders. And then it stops working.\n\nThink about a school library with ten thousand books. A librarian can find any of them by walking a short corridor. Now imagine millions of different kinds of objects, thousands of staff, and every request has to be answered in minutes. Walking becomes the whole job. Searching becomes the whole job. And every extra step, multiplied by millions of orders, becomes days of wasted work. That is why the biggest tricks in this story do not look like speed at all. They look like deleting steps. Amazon never asked how to move a box faster. It kept asking how to move it less.\n\nThe story starts in 1994, near Seattle, when Jeff Bezos founded a company to sell books online. The first orders were packed by hand by a handful of people. One book, one box, one customer. That works beautifully when you sell a few hundred books. It collapses when you sell everything. Books are small, flat and tidy. A kettle, a school bag, a television and a packet of socks are none of those things. Every new product Amazon added made the finding problem a little worse.\n\nThen came a promise. In 2005, Amazon launched Prime in the United States, offering free two-day shipping for a yearly fee. That promise changed the maths. A product now had to be physically close to millions of different buyers at the same time. A box could no longer begin its journey after you ordered it. It had to already be waiting. This is where the story stops being about trucks and starts being about guessing. Amazon had to learn what you would want before you wanted it.\n\nSo, Amazon did something unusual. In 2012, it bought a robotics company called Kiva Systems for about 775 million dollars. Kiva's robots were low, orange and almost flat. They did not carry boxes. They slid under an entire shelf, lifted it, and drove it across the floor to a person standing still. The worker no longer walked to the product. The product walked to the worker. Amazon later renamed the business Amazon Robotics, and today says it runs more than a million robots across its network. Walking was one of the biggest hidden costs in the building. The robots deleted it. So, why can one company ship millions of packages in a single day? The answer is not one thing. It is three things happening at the same time.\n\nThe first is the shelf. Walk into an ordinary shop and the goods are sorted. Cereal with cereal, shoes with shoes. Many Amazon warehouses do the opposite. One bin might hold a toothbrush, a paperback and a dog toy, side by side. It looks like a mess. It is actually a very clever system. Every item and every bin carries a barcode, and the computer records exactly where everything sits. Because the same product is spread across many bins, something you ordered is almost always sitting near a picking station. Sorting by category would send everyone to the same crowded aisle. Chaos spreads the traffic out. The warehouse did not win by being neat. It won by being searchable.\n\nHere is what happens after you press buy. Your order becomes a line of data. The system picks a building close to you that has your items, and a robot brings the right shelf to a station. A screen shows the worker which bin to reach into. The worker pulls the item, scans it, and drops it into a crate. Then the crate rides conveyor belts, where scanners read the barcode and steer each parcel onto the correct route. Nobody carries your order across the building. It moves on belts, at a pace no person could walk, and the whole journey inside can be over in hours.\n\nThere is a quiet hero in all of this, and it is the barcode. Amazon's whole system rests on one humble idea: nothing moves unless a machine has seen it. Every item gets scanned when it arrives, when it goes into a bin, when it comes out, when it enters a crate, and when it leaves the building. This creates a living map, a record of where each of millions of objects is at any moment. The map is what lets the shelf walk, the forecast work, and the relay hand off. Without it, the rest is a very large pile of cardboard.\n\nThe second is the forecast. Remember the two-day promise. If every box started its journey after you ordered, it could never arrive that fast. So, the product has to move first. Amazon studies what people buy, where, and when, and uses that to decide which buildings should hold which products. Imagine a phone case that sells well in Mumbai. The system notices, and the next batch is stocked nearby. In 2013, Amazon was even granted a patent describing anticipatory shipping, where a package starts moving toward an area before anyone has ordered it. Not every box travels that way. But the principle holds. The product did not get faster. It got closer.\n\nEven the date on your screen is part of the system. When you see \"arrives tomorrow,\" the software has already checked which building holds your item, how far it sits from you, and whether a truck and a route have room. It makes a promise only after doing the sums. If the sums change, the promise changes. That is why two people ordering the same thing can see different dates. The promise is not a slogan. It is a calculation.\n\nThe third is the relay. Your parcel does not make one long trip. It makes a chain of short ones. From the fulfilment centre, the warehouse that packed it, it usually goes to a sortation centre, where parcels are grouped by destination. Then it moves to a delivery station, a local building where parcels are loaded for the final stretch. Every handoff is scanned, so the system knows where each box is at each moment. For longer distances, Amazon runs its own cargo planes and a large fleet of trucks. Each stage is simple, narrow and repeated endlessly. No single person understands the whole journey. They just do their one step, again and again. Amazon did not build one giant machine. It built a relay race.\n\nHere is something that will reframe every Amazon plane you have ever seen overhead. It is not the main event. Amazon does run its own cargo flights, with a large air hub at Cincinnati airport in the United States. But planes are the exception. Most parcels travel on trucks, on short hops between buildings that sit close to each other. That is the forecast doing its job. When the product is already nearby, there is no long journey left to fly. The loudest part of the network is the smallest part of the story.\n\nThe last stretch is the hardest. Highways are predictable. Streets, gates and doorbells are not. Amazon uses its own branded vans, many driven by small local companies it calls delivery service partners, along with drivers who sign up through an app called Amazon Flex. Since 2022, some of those vans have been electric ones built by Rivian. Routes are planned by software, which orders the stops so the driver loses as little time as possible. The driver follows a list, scans each parcel, and leaves it at your door. Often a photo is taken as proof. And that is the moment you see the box, at the very end of a trip you never saw.\n\nNow, here is the part most people do not know. A great deal of what arrives in an Amazon box was never owned by Amazon. Independent sellers around the world list their goods on the site, and since 2006 many have used a service called Fulfilment by Amazon, where the seller sends stock to an Amazon building and Amazon packs and ships every order. To you, it is one smooth experience. Behind it, countless small businesses are feeding the same machine. And the machine changes shape depending on where it lives. Amazon began operating in India in 2013. Here, the last stretch is often a person on a scooter or on foot, weaving through lanes that no van could enter.\n\nNone of this is free of argument. Critics point to the mountain of cardboard, the extra vans on city streets, and the pressure placed on warehouse and delivery workers, who are timed and tracked by the same scanners that make the system so smooth. Amazon says it has invested in safety and in electric vehicles. Both views exist, and the debate is part of the story. A system built to remove every wasted second always raises one question: who feels the speed?\n\nStep back for a second, because this whole story is also a quiet mirror. Every service you consider magic is a pile of boring decisions. A shelf that is searchable. A product that is nearby. A parcel that is handed over, one short step at a time. We call it magic because we only see the first click and the last doorbell. Everything in between is built to be invisible. The better the system gets, the less you notice it, and the less you notice it, the more it looks like nothing at all.\n\nWhich means the reason that box feels like magic is not speed. It is distance. The shorter a journey, the less it looks like a journey at all. A robot that carries the shelf. A product that moved days ago. A chain of short handoffs that no one sees whole. To you, it is one tap and one knock on the door. To the system, it is millions of small decisions, made early, so that nothing has to be decided in a hurry. The same package has two stories. In yours, it simply appeared. In the building's, it was never really searched for, never really chased, and never really carried far.\n\nSo, next time a brown box lands on your doorstep, remember what you are really looking at. You are looking at a shelf that walked to a worker. You are looking at a forecast that moved a product before you wanted it. You are looking at a relay of short handoffs, each one scanned, each one small. The shelf, the forecast and the relay. Three things happening at the same time, and not one of them looks like a miracle. That is exactly why it works. And the next time you tap buy, you are not starting a journey. You are finishing one."
  },
  {
    "project": "arrival",
    "file_prefix": "arrival_film_story",
    "text": "हॉलीवुड फिल्म ‘अराइवल’ साल 2016 में रिलीज की गई थी। एलियंस के आने की कहानी पर बनी इस फिल्म में एलियंस से ज्यादा बात भाषा और समय की होती है, और यही कारण है कि फिल्म खत्म होने के बाद बहुत से लोग यह समझ नहीं पाते कि असल में हुआ क्या था। अगर आपने भी यह फिल्म देखी है और इसे समझने में नाकाम रहे हैं, तो यह एपिसोड बिल्कुल आपके लिए ही है। क्योंकि इस एपिसोड में हम न सिर्फ इस फिल्म की कहानी को समझेंगे, बल्कि इसमें इस्तेमाल हुए भाषा के कांसेप्ट को भी अच्छी तरह से समझेंगे। तो चलिए शुरू करते हैं आज का यह एपिसोड।\n\nइससे पहले कि मैं इस फिल्म की कहानी को समझाना शुरू करूँ, इसमें इस्तेमाल हुए एक कांसेप्ट को समझ लें तो बेहतर होगा, जिसे ‘लिंग्विस्टिक रिलेटिविटी’ या ‘सैपिर-वॉर्फ हाइपोथीसिस’ कहते हैं। तो आइए जानते हैं कि यह होता क्या है। इस थ्योरी के मुताबिक आप जिस भाषा में सोचते और बोलते हैं, वह दुनिया को देखने के आपके तरीके को ढालती है। यानी कि भाषा सिर्फ अपनी बात दूसरों तक पहुँचाने का जरिया नहीं है, बल्कि वह आपके सोचने का तरीका भी बदल देती है। फिल्म इस थ्योरी को बहुत आगे तक ले जाती है और मानती है कि अगर आप किसी बिल्कुल अलग तरह की भाषा सीख लें, तो आपका दिमाग भी बिल्कुल अलग तरह से काम करने लगेगा। यहाँ ध्यान देने वाली बात यह है कि असल दुनिया में वैज्ञानिक इस थ्योरी का सिर्फ हल्का रूप ही मानते हैं, यानी कि भाषा हमारी सोच पर कुछ असर जरूर डालती है, पर वह हमें पूरी तरह नहीं बदल देती। फिल्म में इसे कल्पना के तौर पर बहुत बढ़ा-चढ़ाकर दिखाया गया है।\n\nचलिए इसे एक साधारण उदाहरण से समझते हैं। मान लीजिए आपको एक ऐसी भाषा सीखनी है जिसमें पूरा वाक्य एक ही बार में, एक गोले की शक्ल में लिखा जाता है, जिसमें न कोई शुरुआत होती है और न कोई अंत। इस भाषा में कुछ भी लिखने से पहले आपको पूरे वाक्य का नक्शा दिमाग में तैयार करना पड़ेगा, यानी कि वाक्य कैसे खत्म होगा, यह आपको पहले से पता होना चाहिए। शुरुआत में यह बहुत मुश्किल लगेगा, पर सालों तक रोज इसी तरह सोचने से आपकी आदत बदलने लगेगी। फिर आप सिर्फ वाक्य ही नहीं, अपनी जिंदगी की बातें भी इसी तरह सोचने लगेंगे: कोई भी काम शुरू करने से पहले ही उसका अंत जानते हुए। यानी कि जिस भाषा में आपकी सोच ढली, वही आपके समय को देखने का तरीका बन गई। आशा करता हूँ कि आप लिंग्विस्टिक रिलेटिविटी को अब तक अच्छी तरह से समझ चुके होंगे। चलिए अब आते हैं ‘अराइवल’ फिल्म की कहानी पर।\n\nपर कहानी शुरू करने से पहले आपके लिए यह जान लेना बेहद जरूरी है कि इस फिल्म की मुख्य किरदार लुईस बैंक्स जिन पलों को अपनी बेटी की यादें समझकर देखती है, वे यादें हैं ही नहीं। वे उसके भविष्य की झलकियां हैं, जो उसे एलियंस की भाषा सीखने के बाद दिखने लगती हैं। यानी कि फिल्म के शुरुआती सीन में जो बेटी हमें दिखती है, वह अभी पैदा ही नहीं हुई है। मे बी अभी आपको यह थोड़ा कन्फ्यूजिंग लगे, पर देखते जाइए आगे सब कुछ एकदम साफ हो जाएगा। एक और बात, फिल्म में आने वाले एलियंस के सात पैर होते हैं, इसीलिए उन्हें ‘हेप्टापॉड’ कहा जाता है, और उनके स्पेसशिप, जो एक विशाल खोल जैसे दिखते हैं, को ‘शेल’ कहा जाता है। मैं भी इन्हीं नामों का इस्तेमाल करूँगा।\n\nफिल्म की शुरुआत में हमें लुईस बैंक्स दिखती है, जो एक लिंग्विस्ट यानी कि भाषा वैज्ञानिक है। एक झील के किनारे बने अपने घर में वह खड़ी है, और कुछ ही पलों में हम उसकी बेटी हन्ना को नवजात बच्ची से 4 साल की बच्ची, फिर 8 साल की और फिर 12 साल की किशोरी बनते देखते हैं। 12 साल की उम्र में हन्ना एक लाइलाज बीमारी से अस्पताल में मर जाती है। यह सब एक छोटे से मोंटाज में चलता है, और लुईस की आवाज में हम सुनते हैं कि याददाश्त एक अजीब चीज है और हम समय के क्रम में बंधे हुए हैं। इस सीन को याद रखिएगा, क्योंकि कहानी के अंत में हम इसी पर लौटेंगे।\n\nइसके बाद फिल्म वर्तमान में आती है। एक दिन दुनिया भर में 12 विशाल एलियन शेल आसमान से उतरते हैं और अलग-अलग देशों में जमीन से कुछ ऊपर तैरने लगते हैं। कोई हमला नहीं होता, वे बस वहाँ मौजूद हैं। लुईस उस वक्त यूनिवर्सिटी में पढ़ा रही होती है, और उसके स्टूडेंट्स एक-एक करके क्लास छोड़कर न्यूज देखने चले जाते हैं। फिर अमेरिकन आर्मी के कर्नल वेबर उसके पास आते हैं और उसे अमेरिका के मोंटाना में उतरे शेल पर काम करने वाली टीम में शामिल कर लेते हैं। टीम को एलियंस का मकसद पता करना है: वे कौन हैं, कहाँ से आए हैं और क्या चाहते हैं। इसी टीम में इयान डोनेली नाम का एक थ्योरेटिकल फिजिसिस्ट भी है, जो लुईस के साथ शेल के अंदर जाता है। फिल्म के मुताबिक शेल का एक दरवाजा हर 18 घंटे में खुलता है, और टीम को उसी समय अंदर जाना होता है।\n\nअंदर जाकर लुईस और इयान एक लंबी सुरंग से होते हुए एक कमरे में पहुँचते हैं, जहाँ बीच में एक शीशे की दीवार है और उसके पार दो एलियंस दिखते हैं। उनके सात पैर हैं, इसलिए उन्हें हेप्टापॉड कहा जाता है, और इयान दोनों को एबॉट और कॉस्टेलो नाम दे देता है ताकि उन्हें अलग-अलग पहचाना जा सके। हम भी इन्हें इन्हीं नामों से बुलाएंगे। हेप्टापॉड्स की बोली इंसानों की बोली से बिल्कुल अलग है, इसलिए लुईस एक दूसरा रास्ता अपनाती है। वह व्हाइटबोर्ड पर अपना नाम लिखकर और खुद की तरफ इशारा करके उन्हें अपना परिचय देती है, और बाद की मुलाकातों में वह अपना सुरक्षा सूट भी उतार देती है ताकि वे उसे साफ देख सकें। जवाब में हेप्टापॉड्स शीशे के पार धुएं जैसे पदार्थ से गोल आकार बनाते हैं, और यही उनकी लिखी हुई भाषा है।\n\nयहाँ ध्यान देने वाली बात यह है कि हर गोला एक पूरा वाक्य है, जिसकी न कोई शुरुआत है और न कोई अंत। यानी कि वही चीज जो हमने भाषा वाले कांसेप्ट में देखी थी: इंसान शब्द एक के बाद एक लिखते हैं, पर हेप्टापॉड्स पूरा वाक्य एक साथ लिखते हैं। लुईस धीरे-धीरे इस भाषा के शब्द सीखने लगती है, और ठीक वैसे ही जैसे उस उदाहरण में हमने देखा, उसकी सोच बदलने लगती है। उसे जागते हुए भी हन्ना से जुड़े पल दिखने लगते हैं। लुईस को लगता है कि ये उसकी पुरानी यादें हैं, पर अब आप जानते हैं कि असल में ये भविष्य की झलकियां हैं।\n\nएनीवे, चलिए आगे बढ़ते हैं। बाकी 11 शेल्स के पास भी अलग-अलग देशों की टीमें काम कर रही हैं, और सारे देश आपस में अपनी जानकारी शेयर करते हैं। पर जैसे-जैसे वक्त बीतता है, हर देश में डर बढ़ने लगता है, क्योंकि किसी को नहीं पता कि एलियंस आए क्यों हैं। लुईस हेप्टापॉड्स की भाषा के इतने शब्द सीख लेती है कि वह उनसे सबसे बड़ा सवाल पूछ पाती है: तुम यहाँ क्यों आए हो? इसका जवाब जो चिह्न बनकर आता है, उसका मतलब निकलता है, ‘ऑफर वेपन’, यानी कि हथियार पेश करो या हथियार दो।\n\nइस एक जवाब से सब कुछ बदल जाता है। कर्नल वेबर और सीआईए एजेंट हैलपर्न को इसमें खतरा नजर आता है। लुईस कहती है कि यहाँ ‘वेपन’ का मतलब ‘टूल’ यानी कि औजार भी हो सकता है, क्योंकि हमें अभी उनकी भाषा पूरी तरह नहीं आती। पर उस वक्त ज्यादातर लोग इसे धमकी की तरह ही लेते हैं। फिर पता चलता है कि चीन की टीम, जो अपने हेप्टापॉड्स से माहजोंग नाम के खेल के जरिए बात कर रही थी, इसी संदेश को ‘यूज वेपन’ यानी कि हथियार इस्तेमाल करो पढ़ती है। एक में पेशकश है, दूसरे में आदेश। चीन अपनी टीम को बातचीत बंद करने का आदेश दे देता है और उसके पीछे-पीछे बाकी देश भी अपनी जानकारी शेयर करना बंद कर देते हैं। चीन एलियंस को एक अल्टीमेटम भी दे देता है कि अगर वे नहीं गए तो उन पर हमला होगा।\n\nइसी बीच अमेरिकन साइट पर कुछ सैनिक खुद ही एक फैसला ले लेते हैं: वे शेल के अंदर बम लगा देते हैं। लुईस को इस बारे में पता नहीं है, और वह इयान के साथ एक बार फिर शेल के अंदर जाती है, इस उम्मीद में कि वह हेप्टापॉड्स से उस चिह्न का सही मतलब पूछ सके।\n\nजब लुईस और इयान शेल के अंदर होते हैं, तभी बम फट जाता है। हेप्टापॉड्स दोनों को शेल से बाहर धकेल देते हैं, जिसकी वजह से वे बेहोश तो हो जाते हैं पर बच जाते हैं। पर एबॉट इस धमाके में बुरी तरह घायल हो जाता है। जब लुईस को होश आता है, तो आर्मी कैंप खाली हो रहा होता है और सब बाहर निकलने की तैयारी में हैं, और शेल धीरे-धीरे आसमान में ऊपर उठ रहा है। यानी कि लुईस के पास अब बहुत कम वक्त बचा है।\n\nलुईस फिर भी शेल की तरफ लौटती है और अकेले अंदर जाती है। वहाँ कॉस्टेलो उसे बताता है कि एबॉट ‘डेथ प्रोसेस’ में है, यानी कि उसकी मौत करीब है। इसी बातचीत में कॉस्टेलो लुईस को वह जवाब देता है जिसका वह इंतजार कर रही थी। हेप्टापॉड्स यहाँ इंसानों पर हमला करने नहीं आए थे। वे इंसानों को अपनी भाषा देने आए थे, और जिसे हमने ‘वेपन’ समझा था, वह असल में उनकी भाषा है। जी हाँ, यहाँ ‘वेपन’ का मतलब ‘टूल’ था, यानी कि औजार या तोहफा, और वह तोहफा उनकी भाषा है। यह भी पता चलता है कि हेप्टापॉड्स को 3000 साल बाद इंसानों की मदद की जरूरत पड़ेगी, इसीलिए वे आज इंसानों को यह तोहफा दे रहे हैं। यह मदद क्या होगी, यह फिल्म में नहीं बताया गया है।\n\nअब आप यह सोच रहे होंगे कि भाषा देने से इंसानों को क्या फायदा हो सकता है? चलिए मैं समझाता हूँ। याद है इस एपिसोड में शुरू में ही मैंने आपको बताया था कि जिस भाषा में आपकी सोच ढलती है, वही आपके समय को देखने का तरीका बन जाती है? हेप्टापॉड्स के लिए समय सीधी रेखा में नहीं चलता। वे अपनी जिंदगी की सारी घटनाएं, शुरुआत से अंत तक, एक साथ देख सकते हैं। उनकी भाषा सीखने वाला इंसान भी इसी तरह देखने लगता है। यानी कि हेप्टापॉड्स की भाषा सीखना ही वह तोहफा है, क्योंकि उसके जरिए इंसान भी भविष्य को देख सकता है, जैसा कि लुईस के साथ हो रहा था।\n\nअब असली मुसीबत यह है कि चीन के जनरल शांग हमले की तैयारी में हैं और दुनिया युद्ध की कगार पर है। यहाँ फिल्म हमें लुईस की एक और भविष्य की झलक दिखाती है। 18 महीने बाद का एक सरकारी जश्न है, जिसमें सब बड़े देशों के लोग शामिल हैं। वहाँ जनरल शांग लुईस से मिलते हैं और उसे बताते हैं कि उसी ने उन्हें उनके निजी नंबर पर कॉल किया था और उनका मन बदला था। वे उसे वह नंबर दिखाते हैं और फिर उसके कान में एक बात कहते हैं, जो उनकी मरी हुई पत्नी के आखिरी शब्द हैं। लुईस के पास उस वक्त इसका कोई जवाब नहीं है, क्योंकि उसे उस कॉल की याद ही नहीं है। वह अभी तक कॉल कर ही नहीं चुकी है, यानी कि जो कुछ होने वाला है, उसे वह पहले ही देख रही है।\n\nयही भविष्य की झलक उसे बताती है कि उसे क्या करना है। झलक खत्म होते ही लुईस कैंप में लौटती है और एक फोन उठाकर जनरल शांग का वही निजी नंबर मिलाती है, जो उसने भविष्य में अभी-अभी देखा था। अमेरिकन अधिकारियों को पता चल जाता है कि कैंप का एक फोन चीन को कॉल कर रहा है, और वे उसे रोकने की कोशिश करते हैं। पर तब तक लुईस जनरल शांग से बात शुरू कर चुकी होती है। वह उन्हें मंदारिन में उनकी पत्नी के वही आखिरी शब्द दोहराती है, जो उन्होंने उसे भविष्य में बताए थे: युद्ध में कोई विजेता नहीं होता, सिर्फ विधवाएं होती हैं। थोड़ी देर बाद खबर आती है कि चीन पीछे हट गया है। जनरल शांग खुद स्क्रीन पर आकर बताते हैं कि चीन अपनी जानकारी, यानी कि हेप्टापॉड्स से मिला तोहफा, बाकी देशों के साथ शेयर करेगा। उसके पीछे-पीछे बाकी देश भी अपनी जानकारी साझा करने लगते हैं।\n\nइयान बाद में पूछता है कि लुईस को जनरल शांग की पत्नी के आखिरी शब्द कैसे पता थे। लुईस जवाब देती है कि उन्होंने खुद उसे बताए थे, और फिर खुद को सुधारती है कि वे उसे बताएंगे। यहाँ पहली बार हम सीधे देखते हैं कि लुईस के लिए समय का क्रम अब पहले जैसा नहीं रहा। फिर शेल आसमान में ऊपर उठकर गायब हो जाते हैं और दुनिया का खतरा टल जाता है। एनीवे, अब आते हैं फिल्म के असली अंत पर।\n\nफिल्म के आखिरी सीन में हम फिर उसी झील के किनारे वाले घर में पहुँचते हैं, जहाँ से फिल्म शुरू हुई थी। लुईस और इयान अब करीब आ चुके हैं। इयान एक शीशे पर लिखकर लुईस से पूछता है कि क्या वह बच्चा चाहती है, और लुईस मुस्कुराकर हाँ कह देती है। एक बार फिर से मैं आपको यह बता दूँ कि यह फिल्म का शुरुआती सीन ही है। शायद अब आपको यह समझ में आ गया होगा कि पहले सीन में लुईस उस वक्त क्या सोच रही थी। उस वक्त वह जानती थी कि इस हाँ के बाद क्या होने वाला है: हन्ना पैदा होगी, बड़ी होगी, और 12 साल की उम्र में उसी बीमारी से मर जाएगी। फिल्म के शुरू में जो बेटी की ‘यादें’ दिखाई गई थीं, वे असल में इसी ‘हाँ’ के बाद का भविष्य थीं।\n\nअगर हम पूरी कहानी को घटनाओं के असली क्रम में रखें, तो पहले शेल्स उतरते हैं, फिर लुईस हेप्टापॉड्स की भाषा सीखती है और उसे भविष्य दिखने लगता है। उसके बाद वह जनरल शांग को कॉल करके युद्ध रोकती है, शेल्स चले जाते हैं, और लुईस और इयान करीब आते हैं। फिर वही झील वाला सीन, जिसमें लुईस हाँ कहती है, फिर हन्ना का जन्म, उसका बड़ा होना और 12 साल की उम्र में उसकी मौत। फिल्म की कहानी के मुताबिक इयान लुईस और हन्ना को तब छोड़कर चला जाता है जब उसे पता चलता है कि लुईस को यह सब पहले से पता था। फिल्म में यह हिस्सा बहुत छोटा दिखाया गया है, पर यह अंत का सबसे अहम हिस्सा है।\n\nफिल्म के खत्म होने के बाद हमारे मन में दो सवाल आते हैं, जिनको डिस्कस करना जरूरी है। पहला सवाल यह कि अगर लुईस को पता था कि हन्ना बीमारी से मर जाएगी, तो उसने फिर भी उसे जन्म क्यों दिया? जैसा कि हमने देखा, हेप्टापॉड्स की भाषा सीखने के बाद लुईस के लिए समय एक सीधी रेखा नहीं रहा। वह हन्ना की पूरी जिंदगी एक साथ देखती है, यानी कि उसका जन्म, उसका हंसना, उसकी जिद और उसकी मौत, सब कुछ। इसका सीधा सा मतलब यह हुआ कि लुईस के पास दर्द और खुशी को अलग-अलग करके चुनने का विकल्प था ही नहीं। उसे या तो पूरी जिंदगी चुननी थी या फिर कुछ भी नहीं। पर वेट, इयान के नजरिए से देखें तो यह बात इतनी आसान नहीं है, क्योंकि उसे वह सब बताया ही नहीं गया जो लुईस जानती थी। मैं तो यही कहूँगा कि फिल्म हमें यह कहना चाहती है कि अंत जानते हुए भी सफर को अपनाया जा सकता है।\n\nदूसरा सवाल यह कि क्या लुईस वाकई अपना भविष्य बदल सकती थी? फिल्म इसका जवाब हमें जनरल शांग वाले सीन से देती है। लुईस ने जनरल शांग का नंबर और उनकी पत्नी के आखिरी शब्द भविष्य में देखे, और फिर उन्हीं को इस्तेमाल करके युद्ध रोक दिया। यानी कि उसे जो दिखा, उसने वही किया, और उसी से वह भविष्य बना जो उसने देखा था। एक नजर में देखने पर ऐसा लगता है कि वह भविष्य को बदल रही है, पर असल में वह उसे पूरा कर रही है। उसी तरह हन्ना की बीमारी भी फिल्म में पहले से तय दिखती है। मैं तो यही कहूँगा कि लुईस के पास भविष्य को बदलने की ताकत से ज्यादा, उसे जानकर अपनाने की ताकत है। एक और छोटी बात, हन्ना का नाम एक पैलिंड्रोम है, यानी कि उसे आगे से पढ़ो या पीछे से, वह एक ही रहता है, ठीक वैसे ही जैसे हेप्टापॉड्स की वह भाषा, जिसकी न कोई शुरुआत है और न कोई अंत।\n\nदोस्तों, आज के एपिसोड में बस इतना ही। आशा करता हूँ कि यह एपिसोड आपको पसंद आया होगा। अगर ऐसा है तो इसे लाइक और शेयर जरूर करें। अगर आप इस चैनल पर नए हैं तो इसे सब्सक्राइब जरूर करें। तो दोस्तों, मिलते हैं एक और दिलचस्प फिल्म के एक्सप्लेनेशन के साथ अगले एपिसोड में। तब तक के लिए नमस्कार।"
  },
  {
    "project": "whale",
    "file_prefix": "whale_documentary",
    "text": "Right now, on your wrist or your neck or in a bottle in your bathroom, there is probably a perfume. You spray it without thinking. You have never once asked where its warm, sweet, slightly salty glow comes from.\n\nBut for centuries, one of the most prized ingredients in luxury perfume was something a whale had passed through its body. A grey, waxy lump found floating on the sea.\n\nFishermen call it floating gold. Everyone else calls it whale vomit.\n\nAnd the strange part is that this is not a myth. It is a real substance, sold by the gram, hunted on beaches, and smuggled across borders. In some countries, selling it is perfectly legal. In others, you can be arrested for holding a single lump.\n\nSo, what is it? To understand it, you have to go back to the beginning of the question itself. Why would anyone pay a fortune for something that comes out of an animal's gut? And why would a government make it a crime?\n\nThe substance has a proper name. It is ambergris, from the French for grey amber. It forms inside sperm whales, the deep-diving giants that hunt squid in the dark, far below the surface. Adult males are longer than a city bus. They can dive more than a kilometre down and stay under for an hour or more. A squid is soft, but its beak is not. The beak is hard, sharp, and impossible to digest. Many researchers think ambergris is the whale's way of wrapping that sharp material so it does not harm the gut. Only a small fraction of sperm whales are thought to make it at all.\n\nFor a long time, people assumed the whale vomited it. Many researchers now think most of it leaves the other way. That is less romantic, but the nickname stuck.\n\nFresh out of the whale, the lump is dark, soft, and foul. It smells like a stable at the end of a long week. Nobody would put it near their skin.\n\nAnd then it floats away, and the sea starts to work on it.\n\nOver months, or years, sunlight, salt water, and air change it. It hardens. It fades from black to grey, sometimes almost white. The smell softens into something sweet, earthy, and faintly like the sea. By the time a lump washes onto a beach, it is a completely different material from the one that left the whale.\n\nOnce it is ready, people who have held a lump describe sea air, warm skin, a trace of tobacco, and something sweet underneath. It does not smell like a flower or a fruit. It smells like a place. A warm beach at the end of the day, perhaps. That is a quality perfumers have chased for centuries.\n\nBeachcombers who recognised it could find a fortune in the sand. Everyone else walked past it. And for centuries, the people who did recognise it built entire traditions around it. In China, it was called dragon's spittle fragrance, and people burned it as incense. Across the Arabian coast, it was blended into perfume oils and smoke for homes and clothes. In medieval Europe, people carried it in ornamental balls, called pomanders, because they believed a strong scent could keep disease away. It was not just a smell. It was medicine, status, and prayer in one lump. Herman Melville even gave it a whole chapter in Moby-Dick, because whalers dreamed of finding it.\n\nHere is something that will reframe a word you use every day. Amber. The fossil resin, the orange gemstone, the colour of a traffic light. The word comes from the Arabic anbar, which originally meant ambergris. When Europeans met the fossil resin, they gave it the same name, and added the word grey to the older substance to tell them apart. That is the grey in ambergris. One substance gave its name to a gemstone, a colour, and a whole family of scents.\n\nThen came the whalers. From the 1700s, ships crossed the oceans to hunt sperm whales for the oil in their heads, which lit lamps and made candles. Cutting open a dead whale could reveal a lump of ambergris inside. For a crew on a long, unprofitable voyage, that single find could change everything. So the same animal that gave the world light also kept giving up the most expensive scent. It was hunted for what was inside it. And that history is exactly why the law looks the way it does today.\n\nThen came modern perfumery, and ambergris found its true job. A perfume is a race against evaporation. The light, fresh notes, like citrus, escape the skin within minutes. Perfumers need something that slows the escape. They call it a fixative. Ambergris became one of the best. It held the other scents in place for hours.\n\nBut it did something more. It added a soft, warm, skin-like glow that made every other note seem fuller and more alive. One way to picture it: the difference between a flat photograph and a lit room.\n\nIn practice, a perfumer never sprays the lump itself. First, it is dissolved in strong alcohol and left to mature, producing an amber liquid called a tincture. A few drops go into a formula that may contain dozens of ingredients. You would rarely smell it as a headline note. You would smell what it does to everything else. Flowers feel rounder. Woods feel warmer. The whole scent lasts longer. Prices are quoted per gram. Pale, well-aged lumps fetch the most, and the best material has at times been priced at or above gold.\n\nSo, why is it so expensive, so rare, and so tangled up with the law? The answer is not one thing. It is three things happening at the same time.\n\nThe first is the ocean. A whale has to make ambergris, which only a few do. The whale has to release it. The lump has to survive months of drifting in an ocean that covers most of the planet. It has to wash up on a shore where someone is walking, someone who knows what grey wax looks like. Most lumps are probably never found at all.\n\nFinders have a simple test. They heat a needle and touch it to the lump. Real ambergris softens and gives off a sweet, musky smell. Many fakes do not. It is one of the few times a fortune is judged by a hot needle. When a big one does appear, it makes news. In 2021, fishermen off Yemen reportedly found a single lump of well over 100 kilograms, valued at more than a million dollars. That is heavier than most adults. The first reason is not luxury. It is luck.\n\nThe second is time. Fresh ambergris is nearly worthless to a perfumer. The magic happens afterwards, while the lump drifts. Chemists have found that sunlight, air, and salt water slowly break down a waxy compound in the fresh material into smaller, sweeter-smelling molecules. One of those molecules gives ambergris much of its signature scent. You cannot hurry that process. You cannot breed it. You cannot farm it. The sea is the factory, and it works on its own schedule. Ambergris is not finished in the whale. It is finished by the sea.\n\nMany people assume every luxury bottle contains real ambergris. Very few do. Chemists did learn to copy the key molecule in a lab, starting from a plant called clary sage, or from fermented sugar. Most modern perfumes that promise an ambergris note use this copy. It is cheap, steady, and needs no whale. Many perfumers still say the natural lump is rounder and more complex. That is why the real thing never fully disappeared.\n\nThe third is the law, and this is where the story turns dark. After centuries of hunting, sperm whales needed protection. An international moratorium on commercial whaling took effect in the 1980s, and sperm whales are now protected by many national laws. In some places, those laws treat anything from the animal the same way, even when no whale was harmed. In the United States, trading ambergris is illegal. In India, the law protects whales, and trading ambergris is also illegal. Police and forest officials in coastal states regularly report arrests of people carrying lumps worth crores of rupees.\n\nYet the rules are not the same everywhere. In the United Kingdom, for example, a lump found on a beach can legally be kept and sold, because no animal was killed to get it. Same lump, same smell. One side of a border calls it a lucky find. The other side calls it contraband. That gap is where a black market grows.\n\nAnd because a buyer cannot tell where a lump was found just by looking at it, the trade runs on paperwork, trust, and sometimes lies. Fake ambergris, made from wax and resin, is also sold as the real thing. In many places, it is not banned for what it is. It is banned for where it comes from. Fishermen along the coasts of the Arabian Sea and the Indian Ocean have long known what a floating grey lump might be. For a fishing family, one find can change everything. In India, that same find can also bring a visit from the forest department.\n\nNow, here is the part most people do not know. The people who value ambergris most are not always perfumers. In some Gulf homes, a small piece is still burned as incense for special occasions. In some old kitchens, a tiny shaving was added to food and drink as a luxury. The substance did not change across these places. What changed was the story each culture attached to it. Medicine in one place, incense in another, a rare perfume note in a third. That tells you something important. The value of ambergris is not only in the molecule. It is also in what people have agreed to believe about it.\n\nEvery luxury you consider normal began as something odd. A pearl is an oyster's reaction to an irritant. Ambergris is probably a whale's reaction to a squid's beak. In both cases, a small act of biological self-defence ends up on a human neck or wrist, wrapped in a price tag and a story. Someone simply picked it up, smelled it, and decided it was worth more than it looked. So, here is the twist. The reason ambergris feels so precious is not only chemistry. It is narrative. The same lump is waste inside a whale and treasure on a dressing table. It is a lucky find on one beach and contraband in another country. Nothing about the material changes. Only the story around it does.\n\nSo, next time you spray a perfume and catch that warm, salty glow underneath, understand what you are smelling. Even if your bottle holds a laboratory copy, the scent it copies has a history. You are smelling a squid's beak, wrapped by a whale in the dark. You are smelling months of sun and salt on an empty sea. You are smelling a law written to protect an animal that was once hunted without limits.\n\nAmbergris is not valuable for one reason. It is valuable because it is lucky, because it is slow, and because it is so often forbidden. The whale made it. The sea finished it. The law turned it into a secret. And somewhere right now, on a beach you will never visit, a grey stone is lying in the sand, waiting for someone who knows what it is.\n\nGold, you can mine. This, you can only wait for.\n\nSubscribe, and come back for more."
  }
]
voices = [
  {
    "name": "zem_tv",
    "id": "a78698c0"
  },
  {
    "name": "marvel_explaner",
    "id": "27cdbd84"
  },
  {
    "name": "English_insta",
    "id": "3d215f86"
  },
  {
    "name": "sci_fic",
    "id": "8b6300e7"
  }
]

out_base_drive = "/content/drive/MyDrive/VoiceStudioBackup/outputs"
os.makedirs(out_base_drive, exist_ok=True)

local_out = "/content/outputs_ready"
os.makedirs(local_out, exist_ok=True)

status_file = "/content/generation_status.json"

total_jobs = len(tasks) * len(voices)
completed_jobs = 0

status = {
    "total_jobs": total_jobs,
    "completed_jobs": 0,
    "current_job": None,
    "current_progress": 0,
    "jobs": []
}

def save_status():
    try:
        with open(status_file, "w") as f:
            json.dump(status, f, indent=2)
    except:
        pass

save_status()

print("=================================================================", flush=True)
print("🚀 STARTING AUTOMATED GENERATION: 3 SCRIPTS x 4 VOICES = 12 AUDIOS", flush=True)
print("   Language: Auto | Format: MP3 | Watchdog: 1800s", flush=True)
print("=================================================================", flush=True)

job_idx = 0
for t in tasks:
    project = t["project"]
    file_prefix = t["file_prefix"]
    raw_text = t["text"]
    paras = [p.strip() for p in raw_text.split("\n\n") if p.strip()]
    
    proj_drive_dir = os.path.join(out_base_drive, project)
    os.makedirs(proj_drive_dir, exist_ok=True)
    
    proj_local_dir = os.path.join(local_out, project)
    os.makedirs(proj_local_dir, exist_ok=True)

    for v in voices:
        job_idx += 1
        vname = v["name"]
        vid = v["id"]
        out_filename = f"{file_prefix}_{vname}.mp3"
        dst_drive = os.path.join(proj_drive_dir, out_filename)
        dst_local = os.path.join(proj_local_dir, out_filename)

        # Skip if already exists and size > 1MB
        if os.path.exists(dst_drive) and os.path.getsize(dst_drive) > 1024 * 1024:
            file_sz = os.path.getsize(dst_drive)
            print(f"\n⏩ [{job_idx}/{total_jobs}] ALREADY DONE: {project} -> {vname} ({file_sz/1024/1024:.2f} MB)", flush=True)
            if not os.path.exists(dst_local):
                shutil.copyfile(dst_drive, dst_local)
            status["jobs"].append({
                "project": project,
                "voice": vname,
                "file": out_filename,
                "size_mb": round(file_sz/1024/1024, 2),
                "status": "success"
            })
            completed_jobs += 1
            status["completed_jobs"] = completed_jobs
            save_status()
            continue

        status["current_job"] = f"{project} / {vname}"
        status["current_progress"] = 0
        save_status()

        print(f"\n🎙️ [{job_idx}/{total_jobs}] RENDERING: {project} -> {vname} ({len(paras)} paras)...", flush=True)

        # Group 2 paragraphs per chapter for fast rendering and minimal watermark overhead
        chapters = []
        chunk_size = 2
        for c_idx in range(0, len(paras), chunk_size):
            chunk = paras[c_idx:c_idx + chunk_size]
            spans = [
                {
                    "voice_id": vid,
                    "text": p,
                    "pause_ms_after": 500
                }
                for p in chunk
            ]
            chapters.append({
                "title": f"Part {c_idx//chunk_size + 1}",
                "spans": spans
            })

        payload = {
            "chapters": chapters,
            "default_voice": vid,
            "language": "Auto",
            "format": "mp3",
            "bitrate": "192k"
        }

        req = urllib.request.Request(
            "http://localhost:3900/longform/render",
            data=json.dumps(payload).encode('utf-8'),
            headers={"Content-Type": "application/json"}
        )

        t0 = time.time()
        final_output = None
        dur_s = 0
        try:
            with urllib.request.urlopen(req, timeout=1200) as resp:
                for line in resp:
                    l = line.decode('utf-8', errors='ignore').strip()
                    if l.startswith("data: "):
                        try:
                            ev = json.loads(l[6:])
                            ev_type = ev.get("type")
                            if ev_type == "progress":
                                pct = ev.get("percent") or ev.get("progress") or 0
                                status["current_progress"] = pct
                                save_status()
                            elif ev_type == "chapter":
                                c_i = ev.get("index", 0) + 1
                                c_tot = ev.get("total", len(chapters))
                                c_dur = ev.get("duration_s", 0)
                                print(f"   [{vname}] Chapter {c_i}/{c_tot} rendered ({c_dur:.1f}s)", flush=True)
                            elif ev_type == "done":
                                final_output = ev.get("output")
                                dur_s = ev.get("duration_s", 0)
                                print(f"   ✅ Done! Output: {final_output} ({dur_s:.1f}s audio in {time.time()-t0:.1f}s)", flush=True)
                            elif ev_type == "error":
                                print(f"   ❌ Error: {ev.get('error')}", flush=True)
                        except:
                            pass
        except Exception as e:
            print(f"   ❌ HTTP Error: {e}", flush=True)

        if final_output:
            src = os.path.join("/root/.omnivoice/outputs", final_output)
            if os.path.exists(src):
                shutil.copyfile(src, dst_drive)
                shutil.copyfile(src, dst_local)
                file_sz = os.path.getsize(dst_drive)
                print(f"   💾 Saved: {dst_drive} ({file_sz/1024/1024:.2f} MB)", flush=True)
                status["jobs"].append({
                    "project": project,
                    "voice": vname,
                    "file": out_filename,
                    "size_mb": round(file_sz/1024/1024, 2),
                    "duration_s": dur_s,
                    "status": "success"
                })
            else:
                print(f"   ⚠️ Source file not found: {src}", flush=True)
                status["jobs"].append({
                    "project": project,
                    "voice": vname,
                    "file": out_filename,
                    "status": "missing_output"
                })
        else:
            status["jobs"].append({
                "project": project,
                "voice": vname,
                "file": out_filename,
                "status": "failed"
            })

        completed_jobs += 1
        status["completed_jobs"] = completed_jobs
        save_status()
        time.sleep(2)

print("\n🎉 BATCH COMPLETED! All jobs processed.", flush=True)
