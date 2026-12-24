// Small reactive forms in the manner of Angular: controls hold value and state, validators are functions,
// a group collects them, and bindControl() connects a control with its field in the page.

export const Validators = {
  required: (value) => (value.trim() === '' ? 'required' : null),
  email: (value) => (value.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(value.trim()) ? null : 'email'),
  minLength: (length) => (value) => (value.trim() !== '' && value.trim().length < length ? 'minlength' : null),
  maxLength: (length) => (value) => (value.length > length ? 'maxlength' : null),
};

export class FormControl extends EventTarget {
  #value;
  #validators;
  touched = false;
  error = null; // code of the first rule that failed
  serverError = null;

  constructor(value = '', validators = []) {
    super();
    this.#value = value;
    this.#validators = validators;
    this.validate();
  }

  get value() { return this.#value; }
  get valid() { return this.error === null; }
  /** An error is shown once the visitor has left the field, not while typing for the first time. */
  get visibleError() { return this.touched ? this.serverError ?? this.error : this.serverError; }

  setValue(value) {
    this.#value = value;
    this.serverError = null;
    this.validate();
  }

  setValidators(validators) {
    this.#validators = validators;
    this.validate();
  }

  setServerError(code) {
    this.serverError = code;
    this.#changed();
  }

  markAsTouched() {
    this.touched = true;
    this.#changed();
  }

  reset(value = '') {
    Object.assign(this, { touched: false, serverError: null });
    this.#value = value;
    this.validate();
  }

  validate() {
    this.error = null;
    for (const validator of this.#validators) {
      this.error = validator(this.#value);
      if (this.error) break;
    }
    this.#changed();
  }

  #changed() { this.dispatchEvent(new Event('statechange')); }
}

export class FormGroup {
  constructor(controls) { this.controls = controls; }

  get valid() { return Object.values(this.controls).every((control) => control.valid); }
  get firstInvalid() { return Object.keys(this.controls).find((name) => this.controls[name].visibleError ?? this.controls[name].error); }

  markAllAsTouched() { Object.values(this.controls).forEach((control) => control.markAsTouched()); }
  setErrors(errors) { for (const [name, code] of Object.entries(errors)) this.controls[name]?.setServerError(code); }
  reset(values = {}) { for (const [name, control] of Object.entries(this.controls)) control.reset(values[name] ?? ''); }
}

/** Connects a control with an input: value both ways, aria-invalid and the text of the error. */
export function bindControl(control, input, output, messages) {
  const render = () => {
    const code = control.visibleError;
    if (code) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    output.textContent = code ? messages[code] ?? '' : '';
    if (input.value !== control.value) input.value = control.value;
  };
  input.addEventListener('input', () => control.setValue(input.value));
  input.addEventListener('change', () => control.setValue(input.value));
  input.addEventListener('blur', () => control.markAsTouched());
  // On the way back browsers fill the fields again without telling anybody.
  addEventListener('pageshow', () => { if (input.value !== control.value) control.setValue(input.value); });
  control.addEventListener('statechange', render);
  render();
}
