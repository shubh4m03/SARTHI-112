import { buildSmsBody, detectPlatform, SMS_MAX, smsHref } from '@/lib/sms'

const time = new Date(2026, 11, 9, 7, 5)
const cp = (s: string) => Array.from(s).length

describe('buildSmsBody', () => {
  it('includes every part in order', () => {
    const body = buildSmsBody({
      type: 'Road crash',
      place: 'Ferozepur Road flyover',
      condition: 'Two people injured, one bleeding.',
      gps: { lat: 30.9009612, lng: 75.8572771, accuracy: 18.4 },
      time,
    })
    expect(body).toBe(
      '[SARTHI-112] Road crash near Ferozepur Road flyover. Two people injured, one bleeding. ' +
        'GPS: 30.90096,75.85728 (±18 m). Time: 07:05. Sent from my phone.',
    )
  })

  it('omits missing parts cleanly', () => {
    expect(buildSmsBody({ type: 'Fire', time })).toBe('[SARTHI-112] Fire. Time: 07:05. Sent from my phone.')
    expect(buildSmsBody({ type: 'Fire', place: null, condition: '  ', gps: { lat: 1, lng: 2 }, time })).toBe(
      '[SARTHI-112] Fire. GPS: 1.00000,2.00000. Time: 07:05. Sent from my phone.',
    )
  })

  it('formats the time as HH:MM', () => {
    expect(buildSmsBody({ type: 'Flood', time: new Date(2026, 0, 1, 23, 59) })).toContain('Time: 23:59.')
    expect(buildSmsBody({ type: 'Flood', time: new Date(2026, 0, 1, 0, 0) })).toContain('Time: 00:00.')
  })

  it('keeps the condition to one line', () => {
    expect(buildSmsBody({ type: 'Fire', condition: 'smoke\nfrom\t roof.', time })).toContain(' smoke from roof. ')
  })

  it('stays within 300 code points for long Devanagari input, shortening the condition first', () => {
    const condition = 'सड़क पर दो लोग घायल हैं और एक व्यक्ति बेहोश है। '.repeat(20)
    const body = buildSmsBody({
      type: 'सड़क दुर्घटना',
      place: 'लुधियाना फ़िरोज़पुर रोड',
      condition,
      gps: { lat: 30.9, lng: 75.85, accuracy: 12 },
      time,
    })
    expect(cp(body)).toBeLessThanOrEqual(SMS_MAX)
    expect(body).toContain('near लुधियाना फ़िरोज़पुर रोड.')
    expect(body).toContain('…')
    expect(body).toContain('GPS: 30.90000,75.85000 (±12 m).')
    expect(body.endsWith('Time: 07:05. Sent from my phone.')).toBe(true)
    // Cut on a grapheme boundary: the kept text is a prefix of the condition and the next
    // character in the original is not a combining vowel sign or nukta.
    const prefix = '[SARTHI-112] सड़क दुर्घटना near लुधियाना फ़िरोज़पुर रोड. '
    const kept = body.slice(prefix.length, body.indexOf('…'))
    expect(kept.length).toBeGreaterThan(0)
    expect(condition.startsWith(kept)).toBe(true)
    expect(/\p{M}/u.test(condition.charAt(kept.length))).toBe(false)
  })

  it('shortens the place when the condition is gone and it is still too long', () => {
    const body = buildSmsBody({ type: 'Flood', place: 'गाँव '.repeat(100), condition: 'पानी '.repeat(100), time })
    expect(cp(body)).toBeLessThanOrEqual(SMS_MAX)
    expect(body.startsWith('[SARTHI-112] Flood near गाँव')).toBe(true)
    expect(body.endsWith('Sent from my phone.')).toBe(true)
  })

  it('never exceeds 300 even with a huge type label', () => {
    expect(cp(buildSmsBody({ type: 'x'.repeat(1000), time }))).toBeLessThanOrEqual(SMS_MAX)
  })
})

describe('smsHref', () => {
  const body = 'आग near A&B? Time: 07:05.'

  it('Android/other: one link with comma-separated recipients and ?body=', () => {
    const [href, ...rest] = smsHref(['+919876543210', '+918765432109'], body, 'android')
    expect(rest).toEqual([])
    expect(href.startsWith('sms:+919876543210,+918765432109?body=')).toBe(true)
    expect(smsHref(['+919876543210'], body, 'other')[0].startsWith('sms:+919876543210?body=')).toBe(true)
  })

  it('iOS: one link per recipient with &body=', () => {
    const links = smsHref(['+919876543210', '+918765432109'], body, 'ios')
    expect(links).toHaveLength(2)
    expect(links[0].startsWith('sms:+919876543210&body=')).toBe(true)
    expect(links[1].startsWith('sms:+918765432109&body=')).toBe(true)
  })

  it('percent-encodes Devanagari, & and ? in the body', () => {
    const href = smsHref(['112'], body, 'android')[0]
    const encoded = href.slice('sms:112?body='.length)
    expect(encoded).toBe(encodeURIComponent(body))
    expect(encoded).toContain('%E0%A4%86') // आ
    expect(encoded).toContain('%26')
    expect(encoded).toContain('%3F')
    expect(encoded).not.toMatch(/[&?]/)
    expect(decodeURIComponent(encoded)).toBe(body)
  })

  it('strips formatting from recipients', () => {
    expect(smsHref(['+91 98765-43210'], 'x', 'android')[0]).toBe('sms:+919876543210?body=x')
  })
})

describe('detectPlatform', () => {
  it('detects Android, iOS and other', () => {
    expect(detectPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe('android')
    expect(detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('ios')
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('other')
  })
})

describe('unverified SMS (offline or AI busy)', () => {
  it('says NOT VERIFIED, drops the guessed type and quotes the user', () => {
    const body = buildSmsBody({
      type: 'Fire',
      unverified: true,
      condition: 'bike wala gir gaya, aag lag gayi',
      time: new Date(2026, 0, 1, 7, 5),
    })
    expect(body).toBe('[SARTHI-112] NOT VERIFIED. My own words: "bike wala gir gaya, aag lag gayi". Time: 07:05. Sent from my phone.')
    expect(body).not.toContain('Fire')
  })
})

