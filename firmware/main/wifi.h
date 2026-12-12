#pragma once

#include <stdbool.h>
#include "esp_err.h"

/* Initializes NVS and Wi-Fi STA using menuconfig credentials and waits for an IP.
 * Returns ESP_OK if connected, ESP_ERR_INVALID_STATE if SSID is empty, or ESP_FAIL on error. */
esp_err_t wifi_init_sta(void);

/* Returns true if the station currently holds an IPv4 address. */
bool wifi_is_connected(void);