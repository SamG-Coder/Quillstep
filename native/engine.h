#pragma once
// One independently cached English predictor per handle. Call serially on a worker.
// The returned UTF-8/ASCII strings are owned by the handle until the next call.
#ifdef QUILL_BUILD
#define QUILL_API extern "C" __declspec(dllexport)
#else
#define QUILL_API extern "C" __declspec(dllimport)
#endif
QUILL_API void* qs_open(const wchar_t* path);
QUILL_API const char* qs_words(void* handle);
QUILL_API const char* qs_predict(void* handle, const char* context);
QUILL_API void qs_close(void* handle);
