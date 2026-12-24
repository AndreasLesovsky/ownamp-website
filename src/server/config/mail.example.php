<?php

// Copy to config/mail.php on the server and fill in. The file is blocked from the web and never part of
// the repository or of the upload folder, so an update cannot overwrite it.
return [
    'host' => 'mail.example.com',
    'port' => 587,
    'encryption' => 'tls', // 'tls' for port 587, 'ssl' for port 465
    'username' => 'website@own-amp.app',
    'password' => '',
    'from' => 'website@own-amp.app', // must belong to the account above
    'to' => 'hello@own-amp.app',     // where the messages arrive
];
