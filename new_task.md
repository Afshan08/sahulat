these are the different tabels and columsn the hackathon wants us to make.

## Bookings Tabel:
booking_id,customer_id,provider_id,service_id,area,booked_at,scheduled_for,status,quoted_price_pkr,channel

## Bookings Lookup:
booking_id	customer_id	provider_id	service_id	area	booked_at	scheduled_for	status	quoted_price_pkr	channel	service_name	refund_eligible

## Customer Request:
Customer Name	Email	Booking ID	Subject	Message	Date

## Customer:
customer_id,full_name,gender,email,phone,area,city,signup_date,preferred_language

## Payments:
payment_id,booking_id,method,amount_pkr,paid_at,is_flagged_fraud

## Provider Avalibility:
provider_id,date,slot

## Provider:
provider_id,provider_name,service_id,category,areas_served,rating_avg,years_experience,verified,joined_date		

## Reviews:
review_id,booking_id,rating,comment,reviewed_at

## Services:
service_id,category,service_name,min_price_pkr,max_price_pkr

