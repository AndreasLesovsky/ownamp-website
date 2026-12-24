// The contact form. Same rules as src/server/app/ContactForm.php; the server has the last word.
import { note, travelTo } from '../home/travel.js';
import { FormControl, FormGroup, Validators, bindControl } from './reactive.js';

const { required, email, minLength, maxLength } = Validators;

export function initContactForm(form) {
  const texts = JSON.parse(form.querySelector('[data-form-texts]').textContent);
  const status = form.querySelector('[data-form-status]');
  const button = form.querySelector('button[type="submit"]');
  const buttonLabel = button.querySelector('[data-label]');
  const field = (name) => form.elements.namedItem(name);

  const rules = {
    subject: [required],
    name: [maxLength(80)],
    email: [required, email, maxLength(190)],
    google: [email, maxLength(190)],
    devices: [maxLength(160)],
    message: [required, minLength(10), maxLength(4000)],
  };
  const group = new FormGroup(Object.fromEntries(Object.entries(rules).filter(([name]) => field(name)).map(([name, list]) => [name, new FormControl(field(name).value, list)])));
  for (const [name, control] of Object.entries(group.controls)) bindControl(control, field(name), document.getElementById(`contact-${name}-error`), texts.errors[name]);

  // The beta test needs no message, but two more details; the button says what it does.
  const { subject, message } = group.controls;
  const star = form.querySelector('[data-message-required]');
  const adapt = () => {
    const beta = subject.value === 'beta';
    form.dataset.topic = subject.value || 'none';
    message.setValidators(beta ? [maxLength(4000)] : rules.message);
    star.hidden = beta;
    field('message').required = !beta;
    field('message').setAttribute('aria-describedby', beta ? 'contact-message-help contact-message-error' : 'contact-message-error');
    buttonLabel.textContent = beta ? button.dataset.labelBeta : button.dataset.labelOther;
  };
  let topic = null;
  subject.addEventListener('statechange', () => {
    if (topic === subject.value) return;
    topic = subject.value;
    adapt();
  });
  adapt();

  // Calls to action choose the subject. Their address does the same without this script.
  const choose = (event) => {
    const link = event.target.closest?.('a[data-subject]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    subject.setValue(link.dataset.subject);
    if (event.type === 'click' && !link.closest('dialog')) {
      event.preventDefault();
      // Beside the headline the form is in the window at once. Below it, the headline comes first and no keyboard
      // covers what it says.
      const wide = matchMedia('(width >= 68.75em)').matches;
      const title = document.getElementById('contact-title');
      note(link.hash);
      travelTo(form.closest('section'));
      (wide ? field('email') : title).focus({ preventScroll: true });
    }
  };
  document.addEventListener('click', choose);
  document.addEventListener('followed', choose);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    group.markAllAsTouched();
    if (!group.valid) return refuse(texts.invalid);
    status.textContent = '';
    button.disabled = true;
    buttonLabel.textContent = button.dataset.labelSending;
    try {
      let answer = await send();
      // The page was open for hours: the server hands out a new token, which counts after three seconds.
      if (answer.status === 409) {
        await new Promise((resolve) => { setTimeout(resolve, 3500); });
        answer = await send();
      }
      const { ok, errors } = answer.body;
      if (ok) {
        group.reset({ subject: subject.value });
        say(texts.success);
      } else {
        group.setErrors(errors);
        refuse(Object.keys(errors).length ? texts.invalid : texts.failure);
      }
    } catch {
      say(texts.failure);
    } finally {
      button.disabled = false;
      adapt();
    }
  });

  async function send() {
    const response = await fetch(form.action.split('#')[0], { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
    const body = await response.json();
    if (body.token) field('token').value = body.token;
    return { status: response.status, body };
  }

  /** The answer stands above the fields, far from the key that was pressed. */
  function say(text) {
    status.textContent = text;
    status.focus({ preventScroll: true });
    status.scrollIntoView({ block: 'center' });
  }

  function refuse(text) {
    const wrong = field(group.firstInvalid);
    if (!wrong) return say(text);
    status.textContent = text;
    wrong.focus();
  }
}
