<?php

declare(strict_types=1);

/**
 * Protects the form without a session, a cookie or anything about the visitor: a signed time stamp that
 * is valid for some hours, may be used once, and not within the first seconds, which only a script manages.
 */
final class FormToken
{
    public const OK = 'ok';
    public const STALE = 'stale';     // too old, too young or used: a new token helps
    public const REFUSED = 'refused'; // forged, or too many messages in this hour

    private const MIN_SECONDS = 3;
    private const MAX_SECONDS = 6 * 3600;
    private const MAX_PER_HOUR = 40;

    public function __construct(private readonly string $folder)
    {
    }

    public function issue(): string
    {
        $body = time() . '.' . bin2hex(random_bytes(12));

        return $body . '.' . $this->sign($body);
    }

    /** Checks a token and marks it as used. */
    public function redeem(mixed $token): string
    {
        if (!is_string($token) || !preg_match('/^(\d{10})\.([a-f0-9]{24})\.([a-f0-9]{64})$/D', $token, $parts)) {
            return self::REFUSED;
        }
        if (!hash_equals($this->sign($parts[1] . '.' . $parts[2]), $parts[3])) {
            return self::REFUSED;
        }
        $age = time() - (int) $parts[1];
        if ($age > self::MAX_SECONDS || $age < self::MIN_SECONDS) {
            return self::STALE;
        }
        if ($this->usedLastHour() >= self::MAX_PER_HOUR) {
            error_log('Contact form: more than ' . self::MAX_PER_HOUR . ' messages within an hour, further ones are refused.');

            return self::REFUSED;
        }
        // "x" fails if the file exists, so two requests cannot use one token.
        $mark = $this->folder . '/used-' . $parts[2];
        $handle = @fopen($mark, 'x');
        if ($handle === false) {
            if (!is_file($mark)) {
                throw new RuntimeException('The folder storage/ is not writable.');
            }

            return self::STALE;
        }
        fclose($handle);

        return self::OK;
    }

    private function usedLastHour(): int
    {
        $now = time();
        $count = 0;
        foreach (glob($this->folder . '/used-*') ?: [] as $file) {
            $age = $now - (int) @filemtime($file);
            if ($age > self::MAX_SECONDS) {
                @unlink($file);
            } elseif ($age < 3600) {
                $count++;
            }
        }

        return $count;
    }

    private function sign(string $body): string
    {
        return hash_hmac('sha256', $body, $this->key());
    }

    /** The key is made on first use and never leaves the server. */
    private function key(): string
    {
        $file = $this->folder . '/key.php';
        if (!is_file($file)) {
            $code = '<?php return ' . var_export(bin2hex(random_bytes(32)), true) . ";\n";
            if (@file_put_contents($file, $code, LOCK_EX) === false) {
                throw new RuntimeException('The folder storage/ is not writable.');
            }
        }

        return (string) require $file;
    }
}
