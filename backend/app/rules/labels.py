"""Native EN / HI / PA labels for the deterministic templates. Not machine-translated at runtime."""

LANGS = ("en", "hi", "pa")

INCIDENT = {
    "ROAD_CRASH": {"en": "road crash", "hi": "सड़क दुर्घटना", "pa": "ਸੜਕ ਹਾਦਸਾ"},
    "FIRE": {"en": "fire", "hi": "आग", "pa": "ਅੱਗ"},
    "FLOOD": {"en": "flood", "hi": "बाढ़", "pa": "ਹੜ੍ਹ"},
    "BUILDING_COLLAPSE": {"en": "building collapse", "hi": "इमारत गिरना", "pa": "ਇਮਾਰਤ ਡਿੱਗਣਾ"},
    "MEDICAL": {"en": "medical emergency", "hi": "मेडिकल आपात स्थिति", "pa": "ਮੈਡੀਕਲ ਐਮਰਜੈਂਸੀ"},
    "ELECTRICAL": {"en": "electrical accident", "hi": "बिजली दुर्घटना", "pa": "ਬਿਜਲੀ ਹਾਦਸਾ"},
    "VIOLENCE_THREAT": {"en": "violence or threat", "hi": "हिंसा या खतरा", "pa": "ਹਿੰਸਾ ਜਾਂ ਖ਼ਤਰਾ"},
    "OTHER": {"en": "emergency", "hi": "अन्य", "pa": "ਹੋਰ"},
    "UNKNOWN": {"en": "emergency", "hi": "आपात स्थिति", "pa": "ਐਮਰਜੈਂਸੀ"},
}

CONDITION = {
    "BLEEDING": {"en": "visible bleeding", "hi": "खून बह रहा है", "pa": "ਖ਼ੂਨ ਵਗ ਰਿਹਾ ਹੈ"},
    "HEAVY_BLEEDING": {"en": "heavy bleeding", "hi": "बहुत खून बह रहा है", "pa": "ਬਹੁਤ ਖ਼ੂਨ ਵਗ ਰਿਹਾ ਹੈ"},
    "UNCONSCIOUS": {
        "en": "a person is unconscious",
        "hi": "एक व्यक्ति बेहोश है",
        "pa": "ਇੱਕ ਵਿਅਕਤੀ ਬੇਹੋਸ਼ ਹੈ",
    },
    "NOT_BREATHING": {
        "en": "a person is not breathing",
        "hi": "एक व्यक्ति साँस नहीं ले रहा",
        "pa": "ਇੱਕ ਵਿਅਕਤੀ ਸਾਹ ਨਹੀਂ ਲੈ ਰਿਹਾ",
    },
    "TRAPPED": {"en": "someone is trapped", "hi": "कोई फँसा हुआ है", "pa": "ਕੋਈ ਫਸਿਆ ਹੋਇਆ ਹੈ"},
    "BURNS": {"en": "burn injuries", "hi": "जलने की चोटें", "pa": "ਸੜਨ ਦੀਆਂ ਸੱਟਾਂ"},
    "FRACTURE_SUSPECTED": {
        "en": "a possible broken bone",
        "hi": "हड्डी टूटने की आशंका",
        "pa": "ਹੱਡੀ ਟੁੱਟਣ ਦਾ ਸ਼ੱਕ",
    },
    "SMOKE": {"en": "smoke", "hi": "धुआँ", "pa": "ਧੂੰਆਂ"},
    "FIRE_SPREADING": {"en": "fire spreading", "hi": "आग फैल रही है", "pa": "ਅੱਗ ਫੈਲ ਰਹੀ ਹੈ"},
    "WATER_RISING": {"en": "water rising", "hi": "पानी बढ़ रहा है", "pa": "ਪਾਣੀ ਵਧ ਰਿਹਾ ਹੈ"},
    "PERSON_IN_WATER": {
        "en": "a person in the water",
        "hi": "एक व्यक्ति पानी में है",
        "pa": "ਇੱਕ ਵਿਅਕਤੀ ਪਾਣੀ ਵਿੱਚ ਹੈ",
    },
    "ELECTRIC_HAZARD": {
        "en": "live electric wires",
        "hi": "बिजली के खुले तार",
        "pa": "ਬਿਜਲੀ ਦੀਆਂ ਨੰਗੀਆਂ ਤਾਰਾਂ",
    },
    "MOVING_TRAFFIC": {"en": "moving traffic", "hi": "चलता ट्रैफ़िक", "pa": "ਚੱਲਦਾ ਟ੍ਰੈਫ਼ਿਕ"},
    "CROWD": {"en": "a crowd", "hi": "भीड़", "pa": "ਭੀੜ"},
    "OTHER": {"en": "other danger", "hi": "अन्य खतरा", "pa": "ਹੋਰ ਖ਼ਤਰਾ"},
}

SCRIPT = {
    "emergency_at": {
        "en": "Emergency: {type} near {place}.",
        "hi": "आपातकाल: {place} के पास {type}।",
        "pa": "ਐਮਰਜੈਂਸੀ: {place} ਦੇ ਨੇੜੇ {type}।",
    },
    "emergency": {"en": "Emergency: {type}.", "hi": "आपातकाल: {type}।", "pa": "ਐਮਰਜੈਂਸੀ: {type}।"},
    "people": {
        "en": "About {n} people involved.",
        "hi": "लगभग {n} लोग प्रभावित हैं।",
        "pa": "ਲਗਭਗ {n} ਲੋਕ ਪ੍ਰਭਾਵਿਤ ਹਨ।",
    },
    "condition": {"en": "{c}.", "hi": "{c}।", "pa": "{c}।"},
    "danger": {"en": "Danger: {h}.", "hi": "खतरा: {h}।", "pa": "ਖ਼ਤਰਾ: {h}।"},
    "gps": {
        "en": "My GPS location is {lat}, {lng}.",
        "hi": "मेरी GPS लोकेशन {lat}, {lng} है।",
        "pa": "ਮੇਰੀ GPS ਲੋਕੇਸ਼ਨ {lat}, {lng} ਹੈ।",
    },
    "near": {
        "en": "Near {place}.",
        "hi": "{place} के पास।",
        "pa": "{place} ਦੇ ਨੇੜੇ।",
    },
    "caller_reports": {"en": "Caller reports: ", "hi": "कॉलर के अनुसार: ", "pa": "ਕਾਲਰ ਅਨੁਸਾਰ: "},
}

QUESTION = {
    "location_conflict": {
        "en": "You said “{place}”, but your phone is {km} km away. Are you at {place} now?",
        "hi": "आपने “{place}” कहा, लेकिन आपका फ़ोन {km} किमी दूर है। क्या आप अभी {place} पर हैं?",
        "pa": "ਤੁਸੀਂ “{place}” ਕਿਹਾ, ਪਰ ਤੁਹਾਡਾ ਫ਼ੋਨ {km} ਕਿਲੋਮੀਟਰ ਦੂਰ ਹੈ। ਕੀ ਤੁਸੀਂ ਹੁਣ {place} ਤੇ ਹੋ?",
    },
    "location_unconfirmed": {
        "en": "Is the emergency at “{place}”?",
        "hi": "क्या आपात स्थिति “{place}” पर है?",
        "pa": "ਕੀ ਐਮਰਜੈਂਸੀ “{place}” ਤੇ ਹੈ?",
    },
    "type_conflict": {
        "en": "Is there a {said}? The photo looks like a {seen}.",
        "hi": "क्या वहाँ {said} है? फ़ोटो में {seen} दिखता है।",
        "pa": "ਕੀ ਉੱਥੇ {said} ਹੈ? ਫ਼ੋਟੋ ਵਿੱਚ {seen} ਦਿਸਦਾ ਹੈ।",
    },
    "type_unconfirmed": {
        "en": "Is this a {said}?",
        "hi": "क्या यह {said} है?",
        "pa": "ਕੀ ਇਹ {said} ਹੈ?",
    },
    "people_partial": {
        "en": "You said {n}, the photo shows at least {m}. Can you see {n} injured people?",
        "hi": "आपने {n} कहा, फ़ोटो में कम से कम {m} दिखते हैं। क्या आपको {n} घायल लोग दिख रहे हैं?",
        "pa": "ਤੁਸੀਂ {n} ਕਿਹਾ, ਫ਼ੋਟੋ ਵਿੱਚ ਘੱਟੋ-ਘੱਟ {m} ਦਿਸਦੇ ਹਨ। ਕੀ ਤੁਹਾਨੂੰ {n} ਜ਼ਖ਼ਮੀ ਲੋਕ ਦਿਸ ਰਹੇ ਹਨ?",
    },
    "people_unconfirmed": {
        "en": "Are about {n} people involved?",
        "hi": "क्या लगभग {n} लोग प्रभावित हैं?",
        "pa": "ਕੀ ਲਗਭਗ {n} ਲੋਕ ਪ੍ਰਭਾਵਿਤ ਹਨ?",
    },
    "condition_unconfirmed": {
        "en": "Can you confirm: {c}?",
        "hi": "क्या आप पुष्टि कर सकते हैं: {c}?",
        "pa": "ਕੀ ਤੁਸੀਂ ਪੁਸ਼ਟੀ ਕਰ ਸਕਦੇ ਹੋ: {c}?",
    },
}
