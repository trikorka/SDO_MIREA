import asyncio
import io
import json
from datetime import datetime

import pytest
from fastapi import HTTPException, UploadFile
from app.models import Discipline, Task
from app.services.figma_data import brs_summary, discipline_meta, task_meta
from app.services.files import read_and_validate_upload


def test_brs_six_categories():
    discipline = Discipline(name='Тест', brs_policy=json.dumps({'current':45,'semester':40,'attendance':20,'employment':5,'achievements':10,'extra':10,'threshold':40}))
    result = brs_summary(discipline,[{'category':'current','max_score':45,'score':32}],{'percent':100})
    assert len(result['segments']) == 6
    assert result['score'] == 52
    assert result['max_score'] == 130
    assert result['threshold'] == 40


def test_academic_metadata():
    d=Discipline(name='Тест',department='Кафедра',assessment_type='Зачёт',academic_year='2026/27',semester=5,semester_index=1,semester_count=2)
    assert discipline_meta(d)['semester']==5
    assert discipline_meta(d)['assessment_type']=='Зачёт'


def test_task_upload_contract(monkeypatch):
    monkeypatch.setenv('MAX_UPLOAD_SIZE_MB','100')
    t=Task(title='Работа',deadline=datetime.now(),max_score=13,passing_score=5,category='current',examples_json='[{"title":"Пример","url":"https://example.com"}]')
    meta=task_meta(t)
    assert meta['upload_max_files']==5
    assert meta['upload_max_bytes']==100*1024*1024
    assert meta['upload_extensions']==['.mp4','.pdf','.zip']
    assert meta['examples'][0]['title']=='Пример'


def test_mp4_and_pdf_validation(monkeypatch):
    monkeypatch.setenv('MAX_UPLOAD_SIZE_MB','1')
    for name,payload in [('a.mp4',b'\x00\x00\x00\x18ftypisom'),('a.pdf',b'%PDF-1.7')]:
        assert asyncio.run(read_and_validate_upload(UploadFile(filename=name,file=io.BytesIO(payload))))==(name,payload)
    with pytest.raises(HTTPException) as e:
        asyncio.run(read_and_validate_upload(UploadFile(filename='fake.mp4',file=io.BytesIO(b'invalid'))))
    assert e.value.status_code==415
    with pytest.raises(HTTPException) as e:
        asyncio.run(read_and_validate_upload(UploadFile(filename='big.pdf',file=io.BytesIO(b'%PDF-'+b'a'*1048576))))
    assert e.value.status_code==413
