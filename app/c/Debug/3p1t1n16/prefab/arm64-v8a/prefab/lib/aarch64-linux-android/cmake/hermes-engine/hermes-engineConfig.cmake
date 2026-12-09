if(NOT TARGET hermes-engine::hermesvm)
add_library(hermes-engine::hermesvm SHARED IMPORTED)
set_target_properties(hermes-engine::hermesvm PROPERTIES
    IMPORTED_LOCATION "D:/dev-cache/gradle/caches/9.4.1/transforms/51c46b7488735cecbd09f413ee78a7f2/transformed/hermes-android-260318099.0.4-debug/prefab/modules/hermesvm/libs/android.arm64-v8a/libhermesvm.so"
    INTERFACE_INCLUDE_DIRECTORIES "D:/dev-cache/gradle/caches/9.4.1/transforms/51c46b7488735cecbd09f413ee78a7f2/transformed/hermes-android-260318099.0.4-debug/prefab/modules/hermesvm/include"
    INTERFACE_LINK_LIBRARIES ""
)
endif()

