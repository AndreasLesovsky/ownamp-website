<?php

declare(strict_types=1);

use PHPMailer\PHPMailer\PHPMailer;

/** Sends a valid message to the operator over SMTP. Nothing of it is stored on the server. */
final class ContactMailer
{
    private const SUBJECTS = [
        'beta' => 'Beta test', 'question' => 'Question', 'bug' => 'Problem', 'press' => 'Press', 'other' => 'Message',
    ];

    /** @param array<string, mixed> $config content of config/mail.php */
    public function __construct(private readonly array $config)
    {
    }

    /** @param array<string, string> $values */
    public function send(array $values, string $language): void
    {
        $subject = '[OwnAmp] ' . self::SUBJECTS[$values['subject']] . ': ' . ($values['name'] !== '' ? $values['name'] : $values['email']);
        $lines = [
            'Subject:  ' . self::SUBJECTS[$values['subject']],
            'Name:     ' . ($values['name'] ?: '-'),
            'E-mail:   ' . $values['email'],
            'Language: ' . $language,
        ];
        if ($values['subject'] === 'beta') {
            $lines[] = 'Google:   ' . ($values['google'] ?: $values['email']);
            $lines[] = 'Devices:  ' . ($values['devices'] ?: '-');
        }
        $text = implode("\n", $lines) . "\n\n" . ($values['message'] ?: '(no message)') . "\n";

        // Local tests write the mail to a folder instead of sending it.
        if (($this->config['capture'] ?? '') !== '') {
            $mail = ['subject' => $subject, 'reply_to' => $values['email'], 'text' => $text];
            file_put_contents($this->config['capture'] . '/mail-' . hrtime(true) . '.json', json_encode($mail, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));

            return;
        }

        $mail = new PHPMailer(true);
        $mail->isSMTP();
        $mail->Host = (string) $this->config['host'];
        $mail->Port = (int) $this->config['port'];
        $mail->SMTPSecure = (string) $this->config['encryption'];
        $mail->SMTPAuth = true;
        $mail->Username = (string) $this->config['username'];
        $mail->Password = (string) $this->config['password'];
        $mail->Timeout = 15;
        $mail->CharSet = PHPMailer::CHARSET_UTF8;
        $mail->setFrom((string) $this->config['from'], 'OwnAmp Website');
        $mail->addAddress((string) $this->config['to']);
        $mail->addReplyTo($values['email'], $values['name']);
        $mail->Subject = $subject;
        $mail->Body = $text;
        $mail->send();
    }
}
