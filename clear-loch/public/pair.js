'use strict';
const pl = !/^en/i.test(navigator.language) || localStorage.lang === 'pl';
const say = (polish, english) => (pl ? polish : english);
const $ = (id) => document.getElementById(id);
document.documentElement.lang = pl ? 'pl' : 'en';
$('intro').textContent = say(
  'Sparuj ten telefon z komputerem. Kod znajdziesz w ClearLOCH na komputerze: Ustawienia, Telefon.',
  'Pair this phone with the computer. The code is in ClearLOCH on the computer: Settings, Phone.',
);
$('codeLabel').textContent = say('Kod z komputera', 'Code from the computer');
$('nameLabel').textContent = say('Nazwa telefonu', 'Phone name');
$('send').textContent = say('Sparuj', 'Pair');
$('name').value = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : '';
const code = /^#(\d{8})$/.exec(location.hash)?.[1];
if (code) {
  $('code').value = code;
  history.replaceState(null, '', '/');
}
const english = {
  'Zły kod.': 'Wrong code.',
  'Kod wygasł. Pokaż nowy na komputerze.': 'The code expired. Show a new one on the computer.',
};
$('form').onsubmit = async (event) => {
  event.preventDefault();
  $('send').disabled = true;
  try {
    const reply = await fetch('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: $('code').value.trim(), name: $('name').value }),
    });
    if (reply.ok) return location.replace('/');
    const { error } = await reply.json();
    $('note').textContent = pl ? error : english[error] || error;
  } catch {
    $('note').textContent = say('Brak połączenia z komputerem.', 'No connection to the computer.');
  }
  $('send').disabled = false;
};
