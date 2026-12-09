# The pixel tools as an AWS Lambda container: Python with Pillow, NumPy and OpenCV, which a Node function cannot carry.
FROM public.ecr.aws/lambda/python:3.13

COPY requirements.txt ${LAMBDA_TASK_ROOT}/
RUN pip install --no-cache-dir --only-binary=:all: -r ${LAMBDA_TASK_ROOT}/requirements.txt

COPY handler.py product_lock.py pack_check.py cap_check.py pick_check.py photo_finish.py food_crop.py headline.py box_print.py food_grade.py graphic_layout.py exposure.py shape_fix.py label_transfer.py lock_measure.py print_patch.py paper_clean.py detail_merge.py patch_merge.py tone_match.py ${LAMBDA_TASK_ROOT}/

CMD ["handler.handler"]
