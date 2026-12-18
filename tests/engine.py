"""Exercise the packaged engine through its public stdin/stdout interface."""
from pathlib import Path
import json
import statistics
import subprocess
import sys
import time

exe = Path(sys.argv[1] if len(sys.argv)>1 else 'dist/Quillstep.Cli.exe').resolve()
child = subprocess.Popen([exe], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)


def predict(prompt):
    child.stdin.write(prompt+'\n')
    child.stdin.flush()
    words = json.loads(child.stdout.readline())
    assert len(set(words))==len(words) <= 3
    assert all(w.isalpha() and w.islower() for w in words)
    return words


try:
    train = predict('meet you at the train')
    assert train[0]=='station', train
    assert predict('the quick brown')[0]=='fox'
    assert predict('the check engine')[0]=='light'
    assert predict('meet you at the train')==train
    assert predict('')==[]
    assert predict('MEET you at the train')==train
    long_prompt='the '*140+'quick brown'
    long_result=predict(long_prompt)
    assert len(long_result)==3
    assert predict('')==[]
    assert predict(long_prompt)==long_result
    assert predict('meet you at the train')==train
    text='today'
    predict(text)
    times=[]
    for word in ('I am writing a short letter to a friend about the trip we are planning for the weekend '
                 'we want to visit the lake in the mountains and watch the sunrise over the water').split():
        text+=' '+word
        start=time.perf_counter()
        assert len(predict(text))==3
        times.append((time.perf_counter()-start)*1000)
    print('Incremental CLI, words',len(times),'median ms',round(statistics.median(times),2),
          'P95 ms',round(statistics.quantiles(times,n=20,method='inclusive')[18],2))
finally:
    child.stdin.close()
    assert child.wait(timeout=10)==0
