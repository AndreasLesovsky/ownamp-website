<?php

declare(strict_types=1);

/**
 * State and validation of the contact form. Mirrors the client-side rules in src/scripts/forms/contact.js;
 * the rules here decide. Errors are codes ("required"), the texts belong to the page's language.
 */
final class ContactForm
{
    public const SUBJECTS = ['beta', 'question', 'bug', 'press', 'other'];

    private const MAX_LENGTH = ['name' => 80, 'email' => 190, 'google' => 190, 'devices' => 160, 'message' => 4000];

    /** @var array<string, string> */
    private array $values = ['subject' => '', 'name' => '', 'email' => '', 'google' => '', 'devices' => '', 'message' => ''];

    /** @var array<string, string> field => error code */
    private array $errors = [];

    private string $status = '';

    /** @param array<string, mixed> $texts the texts under "contact" of the page's language */
    public function __construct(private readonly array $texts, private readonly FormToken $token, string $subject)
    {
        $this->values['subject'] = in_array($subject, self::SUBJECTS, true) ? $subject : '';
    }

    /** @param array<string, mixed> $input */
    public function fill(array $input): void
    {
        foreach (array_keys($this->values) as $name) {
            $value = $input[$name] ?? '';
            // Browsers count a line break as one character but send two.
            $this->values[$name] = is_string($value) ? trim(str_replace("\r\n", "\n", $value)) : '';
        }
    }

    public function validate(): bool
    {
        $this->errors = [];
        foreach (self::MAX_LENGTH as $name => $max) {
            if (mb_strlen($this->values[$name]) > $max) {
                $this->errors[$name] = 'maxlength';
            }
        }
        if (!in_array($this->values['subject'], self::SUBJECTS, true)) {
            $this->errors['subject'] = 'required';
        }
        $this->validateAddress('email', true);
        $this->validateAddress('google', false);

        // The message is optional for the beta test only.
        $length = mb_strlen($this->values['message']);
        if ($this->values['subject'] !== 'beta' && !isset($this->errors['message'])) {
            if ($length === 0) {
                $this->errors['message'] = 'required';
            } elseif ($length < 10) {
                $this->errors['message'] = 'minlength';
            }
        }
        // Single-line fields end up in mail headers and must stay single lines.
        foreach (['name', 'devices'] as $name) {
            $this->values[$name] = trim((string) preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $this->values[$name]));
        }

        return $this->errors === [];
    }

    private function validateAddress(string $name, bool $required): void
    {
        $value = $this->values[$name];
        if (isset($this->errors[$name])) {
            return;
        }
        if ($value === '') {
            if ($required) {
                $this->errors[$name] = 'required';
            }
        } elseif (filter_var($value, FILTER_VALIDATE_EMAIL) === false) {
            $this->errors[$name] = 'email';
        }
    }

    /** @return array<string, string> */
    public function values(): array
    {
        return $this->values;
    }

    /** @return array<string, string> */
    public function errors(): array
    {
        return $this->errors;
    }

    public function succeed(): void
    {
        $this->values = array_fill_keys(array_keys($this->values), '');
        $this->status = (string) $this->texts['success'];
    }

    public function fail(): void
    {
        $this->status = (string) $this->texts[$this->errors === [] ? 'failure' : 'invalid'];
    }

    // What the page prints. Every method returns escaped HTML.

    public function value(string $name): string
    {
        return self::escape($this->values[$name]);
    }

    public function error(string $name): string
    {
        $code = $this->errors[$name] ?? null;

        return $code === null ? '' : self::escape((string) ($this->texts['errors'][$name][$code] ?? $this->texts['invalid']));
    }

    public function invalid(string $name): string
    {
        return isset($this->errors[$name]) ? ' aria-invalid="true"' : '';
    }

    public function selected(string $name, string $option): string
    {
        return $this->values[$name] === $option ? ' selected' : '';
    }

    public function status(): string
    {
        return self::escape($this->status);
    }

    /** Without a token a message is refused, with the mail address as the way out; the page itself stays whole. */
    public function token(): string
    {
        try {
            return $this->token->issue();
        } catch (Throwable $error) {
            error_log('Contact form: ' . $error->getMessage());

            return '';
        }
    }

    private static function escape(string $text): string
    {
        return htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }
}
