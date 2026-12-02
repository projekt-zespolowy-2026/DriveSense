idf_component_register(SRCS "main.c" "storage.c"
                       PRIV_REQUIRES spi_flash
                       INCLUDE_DIRS ".")

littlefs_create_partition_image(storage ../data FLASH_IN_PROJECT)
