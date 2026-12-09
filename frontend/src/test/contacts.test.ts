import { clearContacts, loadContacts, normalizeIndianPhone, saveContacts } from '@/lib/contacts'

const KEY = 'sarthi.contacts'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('normalizeIndianPhone', () => {
  it.each([
    ['9876543210', '+919876543210'],
    ['+91 98765 43210', '+919876543210'],
    ['09876543210', '+919876543210'],
    ['91-9876543210', '+919876543210'],
    ['6000000000', '+916000000000'],
    ['011-1078', '0111078'],
    ['0172-2740000', '01722740000'],
    ['112', '112'],
    ['1098', '1098'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeIndianPhone(input)).toBe(expected)
  })

  it.each([['12345'], ['5876543210'], ['98765abcde'], ['call me'], ['98765432101'], ['+1 2025550123'], [''], ['+911078']])(
    'rejects %s',
    (input) => {
      expect(normalizeIndianPhone(input)).toBeNull()
    },
  )
})

describe('contacts storage', () => {
  const five = Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, phone: `98765432${10 + i}` }))

  it('saves normalised contacts and loads them back', () => {
    saveContacts([{ name: ' Asha ', phone: '+91 98765 43210' }])
    expect(loadContacts()).toEqual([{ name: 'Asha', phone: '+919876543210' }])
  })

  it('allows at most 5 contacts', () => {
    saveContacts(five)
    expect(loadContacts()).toHaveLength(5)
    expect(() => saveContacts([...five, { name: 'Six', phone: '9876543299' }])).toThrow()
    expect(loadContacts()).toHaveLength(5)
  })

  it('rejects invalid contacts without saving', () => {
    expect(() => saveContacts([{ name: 'A', phone: '12345' }])).toThrow()
    expect(() => saveContacts([{ name: '  ', phone: '9876543210' }])).toThrow()
    expect(loadContacts()).toEqual([])
  })

  it('clear all removes every contact', () => {
    saveContacts(five)
    clearContacts()
    expect(loadContacts()).toEqual([])
  })

  it('tolerates corrupt JSON and bad entries', () => {
    localStorage.setItem(KEY, '{not json')
    expect(loadContacts()).toEqual([])
    localStorage.setItem(KEY, JSON.stringify({ name: 'x' }))
    expect(loadContacts()).toEqual([])
    localStorage.setItem(
      KEY,
      JSON.stringify([null, 7, { name: 'Ok', phone: '9876543210' }, { name: 'Bad', phone: 'abc' }, { name: 1 }]),
    )
    expect(loadContacts()).toEqual([{ name: 'Ok', phone: '+919876543210' }])
  })

  it('tolerates localStorage throwing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(loadContacts()).toEqual([])
    expect(() => saveContacts([{ name: 'A', phone: '9876543210' }])).not.toThrow()
    expect(() => clearContacts()).not.toThrow()
  })
})
