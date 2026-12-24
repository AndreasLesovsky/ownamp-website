<?php

/**
 * Included at the top of the landing page of every language. Provides $form for the page and answers the
 * form: as JSON for the script (Accept: application/json), otherwise by printing the page with the result.
 */

declare(strict_types=1);

require_once __DIR__ . '/ContactForm.php';
require_once __DIR__ . '/FormToken.php';
require_once __DIR__ . '/ContactMailer.php';

$form = (static function (): ContactForm {
    $root = dirname(__DIR__);
    /** @var array{languages: array<string, array<string, mixed>>, default_subject: string} $texts */
    $texts = require __DIR__ . '/texts.php';

    $posted = $_SERVER['REQUEST_METHOD'] === 'POST';
    $requested = $posted ? ($_POST['language'] ?? '') : basename(dirname((string) $_SERVER['SCRIPT_NAME']));
    $language = is_string($requested) && isset($texts['languages'][$requested]) ? $requested : (string) array_key_first($texts['languages']);

    // Local servers name a folder and a mail configuration outside the files for the upload.
    $token = new FormToken(getenv('OWNAMP_STORAGE') ?: $root . '/storage');
    $subject = is_string($_GET['subject'] ?? null) ? $_GET['subject'] : $texts['default_subject'];
    $form = new ContactForm($texts['languages'][$language], $token, $subject);
    if (!$posted) {
        return $form;
    }

    $form->fill($_POST);
    $code = 422;
    if ($form->validate()) {
        try {
            // The answer is honest in every case: whoever sees "arrived" can rely on it.
            $trapped = ($_POST['website'] ?? '') !== '';
            $state = $trapped ? FormToken::REFUSED : $token->redeem($_POST['token'] ?? null);
            if ($state === FormToken::OK) {
                $file = getenv('OWNAMP_MAIL_CONFIG') ?: $root . '/config/mail.php';
                if (!is_file($file)) {
                    throw new RuntimeException(basename($file) . ' is missing.');
                }
                foreach (['Exception', 'PHPMailer', 'SMTP'] as $class) {
                    require_once __DIR__ . '/phpmailer/' . $class . '.php';
                }
                (new ContactMailer(require $file))->send($form->values(), $language);
            }
            $code = match ($state) {
                FormToken::OK => 200,
                FormToken::STALE => 409,
                default => 503,
            };
        } catch (Throwable $error) {
            // The message names the technical reason only, never what was written.
            error_log('Contact form: ' . get_class($error) . ': ' . $error->getMessage());
            $code = 503;
        }
    }

    if (str_contains((string) ($_SERVER['HTTP_ACCEPT'] ?? ''), 'application/json')) {
        http_response_code($code);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        echo json_encode(['ok' => $code === 200, 'errors' => (object) $form->errors(), 'token' => $form->token()], JSON_THROW_ON_ERROR);
        exit;
    }

    http_response_code($code);
    header('Cache-Control: no-store');
    $code === 200 ? $form->succeed() : $form->fail();

    return $form;
})();
